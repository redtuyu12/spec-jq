// L84-literal-parse: `tonumber` of a string and `fromjson` make literals of the numbers they read, as jq-1.8.2
// does (`"1.000" | tonumber | tojson` is "1.000", `"[1e3]" | fromjson | tojson` is "[1E+3]"), and `tonumber` of a
// literal gives it back as it is. Its row is in DESIGN.md "Leaves", its contract in "Wave 4: conformance". The
// leaf registers nothing: it refines the two builtins L48-convert and L49-fromjson registered, outside the plain
// shim L81 put round them, so each refinement sees its input as it is and calls the entry it wraps for everything
// it leaves alone — what either builtin accepts, and the messages either raises, stay L48's and L49's.
//
// A number the two read becomes the literal of its text, through L81's parseDecimal and literalOf, with the one
// correction decNumber itself applies (src/jv.c reads a literal through decNumberFromString in jq's context):
// a coefficient of zero has its exponent clamped into range, a nonzero number whose adjusted exponent passes
// 999999999 overflows to the plain double (an infinity), and one whose exponent falls below -1147483646 is
// rounded away digit by digit (half up) at that exponent, to zero when nothing is left. The words the two accept
// (inf, infinity, nan, snan) make no literal: jq answers the plain double for them, as it does for an overflow.
//
// An input neither builtin accepts is refused here, with L48's and L49's own message (core/messages.js
// typeError) quoted against the input as it is: behind the plain shim the message would quote a literal by its
// double, where jq quotes it by its text (1.000 | fromjson is "number (1.000) only strings can be parsed").

import { isLiteral, noteContainer } from '../core/literal.js';
import { typeError } from '../core/messages.js';
import { refine } from '../core/registry.js';
import { isObject, newObject } from '../core/value.js';
import { literalOf, parseDecimal } from './literal-text.js';

// --- the decimal of a text, as decNumber holds it -----------------------------------------------------------------

/** decNumber's largest adjusted exponent in jq's literal context: past it a nonzero number overflows. */
const MAX_ADJUSTED = 999999999;
/** decNumber's smallest exponent in jq's literal context: below it a coefficient is rounded away. */
const MIN_EXPONENT = -1147483646;

/** `digits` plus one, as text: a carry out of the top digit grows a leading 1 and a tail of zeros. */
function incrementDigits(digits) {
  let at = digits.length - 1;
  while (at >= 0 && digits[at] === '9') at -= 1;
  if (at < 0) return `1${'0'.repeat(digits.length)}`;
  return `${digits.slice(0, at)}${String.fromCharCode(digits.charCodeAt(at) + 1)}${'0'.repeat(digits.length - 1 - at)}`;
}

/**
 * The coefficient after `drop` digits fall off its right at the smallest exponent, the dropped part rounding
 * half up: a first dropped digit of 5 or more rounds the kept part up, and a coefficient dropped whole is 1
 * when its first digit rounds up, else 0.
 */
function dropDigits(digits, drop) {
  if (drop >= digits.length) return drop === digits.length && digits[0] >= '5' ? '1' : '0';
  const kept = digits.slice(0, digits.length - drop);
  return digits[digits.length - drop] >= '5' ? incrementDigits(kept) : kept;
}

/**
 * The decimal jq-1.8.2's literal of `text` holds, or null when the text overflows: then there is no literal
 * and the plain double the wrapped builtin made (an infinity) stands.
 */
function literalDecimal(text) {
  const decimal = parseDecimal(text);
  if (decimal.digits === '0') {
    decimal.exponent = Math.min(Math.max(decimal.exponent, MIN_EXPONENT), MAX_ADJUSTED);
    return decimal;
  }
  if (decimal.exponent + decimal.digits.length - 1 > MAX_ADJUSTED) return null;
  if (decimal.exponent < MIN_EXPONENT) {
    decimal.digits = dropDigits(decimal.digits, MIN_EXPONENT - decimal.exponent);
    decimal.exponent = MIN_EXPONENT;
  }
  return decimal;
}

/** The LiteralNumber of a number `text`, or null when the text overflows to a plain infinity. */
function parsedLiteral(text) {
  const decimal = literalDecimal(text);
  return decimal === null ? null : literalOf(decimal);
}

// --- tonumber -------------------------------------------------------------------------------------------------------

/** A decimal number text, jq's grammar: the only strings whose tonumber is a literal (the words stay plain). */
const NUMBER_TEXT = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;

function refineTonumber(entry) {
  if (entry.fn === undefined) return entry;
  const inner = entry.fn;
  return {
    ...entry,
    fn: (input) => {
      if (isLiteral(input)) return input;
      if (typeof input === 'string') {
        const value = inner(input);
        return NUMBER_TEXT.test(input) ? parsedLiteral(input) ?? value : value;
      }
      if (typeof input === 'number') return inner(input);
      throw typeError(input, 'cannot be parsed as a number');
    },
  };
}

// --- fromjson -------------------------------------------------------------------------------------------------------
//
// The wrapped builtin has already read the text with jq's own parser, so the text is valid JSON and its answer
// the plain value. What remains is to find the number tokens the parser read and make each a literal in place:
// a scan of the text records, for every decimal token, the path of the value it became (an object's member
// under its decoded key, an array's under its index; a repeated key keeps its last token, as the parser keeps
// its last value), and the answer is rebuilt along those paths with each number replaced by its literal, every
// container that gains one marked (core/literal.js noteContainer). A token the scan and the value disagree on
// is left plain: the scan only ever runs on a text the parser accepted, so the two cannot disagree.

/** The bytes jq's parser treats as ending a literal token: whitespace, a quote and the structural characters. */
const DELIMITERS = new Set([' ', '\t', '\n', '\r', '"', '[', ']', '{', '}', ',', ':']);

/** A decimal token of a JSON text (jq's number grammar, sign included): the words inf and nan stay plain. */
const DECIMAL_TOKEN = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;

/** The one-character escapes of a JSON string, by the character after the backslash. */
const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };

/** Every decimal number token of a valid JSON `text`, as a map from its value's path (JSON text) to its text. */
function numberTokens(text) {
  const tokens = new Map();
  let pos = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  function skipSpace() {
    while (pos < text.length) {
      const ch = text[pos];
      if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') return;
      pos += 1;
    }
  }

  function scanString() {
    pos += 1;
    let out = '';
    for (;;) {
      const ch = text[pos];
      if (ch === '"') {
        pos += 1;
        return out;
      }
      if (ch !== '\\') {
        out += ch;
        pos += 1;
        continue;
      }
      const esc = text[pos + 1];
      if (esc !== 'u') {
        out += ESCAPES[esc];
        pos += 2;
        continue;
      }
      const code = parseInt(text.slice(pos + 2, pos + 6), 16);
      if (code >= 0xd800 && code <= 0xdbff && text[pos + 6] === '\\' && text[pos + 7] === 'u') {
        out += String.fromCharCode(code, parseInt(text.slice(pos + 8, pos + 12), 16));
        pos += 12;
      } else {
        out += code >= 0xdc00 && code <= 0xdfff ? '\uFFFD' : String.fromCharCode(code);
        pos += 6;
      }
    }
  }

  function scanValue(path) {
    skipSpace();
    const ch = text[pos];
    if (ch === '{') return scanObject(path);
    if (ch === '[') return scanArray(path);
    if (ch === '"') {
      scanString();
      return;
    }
    const start = pos;
    while (pos < text.length && !DELIMITERS.has(text[pos])) pos += 1;
    const token = text.slice(start, pos);
    if (DECIMAL_TOKEN.test(token)) tokens.set(JSON.stringify(path), token);
  }

  function scanObject(path) {
    pos += 1;
    skipSpace();
    if (text[pos] === '}') {
      pos += 1;
      return;
    }
    for (;;) {
      skipSpace();
      const key = scanString();
      skipSpace();
      pos += 1;
      scanValue([...path, key]);
      skipSpace();
      if (text[pos] !== ',') {
        pos += 1;
        return;
      }
      pos += 1;
    }
  }

  function scanArray(path) {
    pos += 1;
    skipSpace();
    if (text[pos] === ']') {
      pos += 1;
      return;
    }
    let index = 0;
    for (;;) {
      scanValue([...path, index]);
      index += 1;
      skipSpace();
      if (text[pos] !== ',') {
        pos += 1;
        return;
      }
      pos += 1;
    }
  }

  scanValue([]);
  return tokens;
}

/** `value` with the number at every path of `tokens` replaced by that token's literal, rebuilt where changed. */
function literalize(value, tokens, path) {
  if (typeof value === 'number') {
    const token = tokens.get(JSON.stringify(path));
    if (token === undefined || Number(token) !== value) return value;
    return parsedLiteral(token) ?? value;
  }
  if (Array.isArray(value)) {
    let changed = false;
    const out = value.map((item, index) => {
      const next = literalize(item, tokens, [...path, index]);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? noteContainer(out) : value;
  }
  if (isObject(value)) {
    let changed = false;
    const out = newObject();
    for (const key of Object.keys(value)) {
      const next = literalize(value[key], tokens, [...path, key]);
      if (next !== value[key]) changed = true;
      out[key] = next;
    }
    return changed ? noteContainer(out) : value;
  }
  return value;
}

function refineFromjson(entry) {
  if (entry.fn === undefined) return entry;
  const inner = entry.fn;
  return {
    ...entry,
    fn: (input) => {
      if (typeof input !== 'string') throw typeError(input, 'only strings can be parsed');
      const value = inner(input);
      const tokens = numberTokens(input);
      return tokens.size === 0 ? value : literalize(value, tokens, []);
    },
  };
}

refine('builtin', 'tonumber/0', refineTonumber);
refine('builtin', 'fromjson/0', refineFromjson);
