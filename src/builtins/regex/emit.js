// L70-regex, the emitter: turns the parser's tree (./parse.js) into a JavaScript RegExp source. Every capturing
// group is renamed to a synthetic name g<N> in opening order, so backreferences are all \k<gN> (no octal
// ambiguity, and duplicate Oniguruma names survive: each gets its own g<N> and is reported under its own name).
// Atomic groups and possessive quantifiers, which JavaScript lacks, become a lookahead that captures the
// atomic span into an injected group, followed by a backreference that consumes exactly that span.

import { regexError } from './defs.js';

const SET_FRAGMENTS = {
  digit: '\\p{Nd}',
  space: '\\p{White_Space}',
  word: '\\p{L}\\p{M}\\p{N}\\p{Pc}\\u200C\\u200D',
  hex: '0-9A-Fa-f',
};

const WORD_CLASS = `[${SET_FRAGMENTS.word}]`;

const ANCHORS = {
  start: '(?<![\\s\\S])',
  endStrict: '(?![\\s\\S])',
  end: '(?=\\n?(?![\\s\\S]))',
  startLine: '(?<=^|\\n)',
  endLine: '(?=\\n|$)',
  boundary: `(?:(?<=${WORD_CLASS})(?!${WORD_CLASS})|(?<!${WORD_CLASS})(?=${WORD_CLASS}))`,
  nboundary: `(?:(?<=${WORD_CLASS})(?=${WORD_CLASS})|(?<!${WORD_CLASS})(?!${WORD_CLASS}))`,
};

/** Emits {source, groups, onigToJs}: groups[jsIndex - 1] is {onig, name} for each JavaScript group. */
export function emitPattern(ast, names) {
  const ctx = { count: 0, groups: [], onigToJs: new Map(), names };
  assign(ast, ctx);
  return { source: emit(ast, ctx), groups: ctx.groups, onigToJs: ctx.onigToJs };
}

function assign(node, ctx) {
  switch (node.t) {
    case 'alt':
      for (const b of node.branches) assign(b, ctx);
      break;
    case 'seq':
      for (const item of node.items) assign(item, ctx);
      break;
    case 'group':
      node.js = ++ctx.count;
      ctx.groups.push({ onig: node.index, name: node.name });
      ctx.onigToJs.set(node.index, node.js);
      assign(node.child, ctx);
      break;
    case 'atomic':
      node.js = ++ctx.count;
      ctx.groups.push({ onig: null, name: null });
      assign(node.child, ctx);
      break;
    case 'quant':
      if (node.possessive) {
        node.js = ++ctx.count;
        ctx.groups.push({ onig: null, name: null });
      }
      assign(node.child, ctx);
      break;
    case 'nc':
    case 'flags':
    case 'look':
      assign(node.child, ctx);
      break;
    default:
      break;
  }
}

function emit(node, ctx) {
  switch (node.t) {
    case 'alt':
      return node.branches.map((b) => emit(b, ctx)).join('|');
    case 'seq':
      return node.items.map((item) => emit(item, ctx)).join('');
    case 'empty':
      return '';
    case 'char':
      return emitChar(node.cp);
    case 'dot':
      return node.all ? '[\\s\\S]' : '[^\\n]';
    case 'anchor':
      return ANCHORS[node.kind];
    case 'class':
      return compileClass(node);
    case 'group':
      return `(?<g${node.js}>${emit(node.child, ctx)})`;
    case 'nc':
      return `(?:${emit(node.child, ctx)})`;
    case 'flags':
      return `(?${node.i ? 'i' : '-i'}:${emit(node.child, ctx)})`;
    case 'look':
      return `(?${{ 'a+': '=', 'a-': '!', 'b+': '<=', 'b-': '<!' }[node.kind]}${emit(node.child, ctx)})`;
    case 'atomic':
      return `(?=(?<g${node.js}>${emit(node.child, ctx)}))\\k<g${node.js}>`;
    case 'backref':
      return `\\k<g${ctx.onigToJs.get(node.index)}>`;
    case 'backrefName': {
      const all = ctx.names.get(node.name) ?? [];
      if (all.length === 1) return `\\k<g${ctx.onigToJs.get(all[0])}>`;
      return `(?:${all.map((ix) => `\\k<g${ctx.onigToJs.get(ix)}>`).join('|')})`;
    }
    case 'quant':
      return emitQuant(node, ctx);
    default:
      throw regexError(`cannot emit ${node.t}`);
  }
}

const UNIT_TYPES = new Set(['char', 'dot', 'class', 'group', 'nc', 'flags', 'look', 'backref', 'backrefName']);

function emitQuant(node, ctx) {
  let child = emit(node.child, ctx);
  if (!UNIT_TYPES.has(node.child.t)) child = `(?:${child})`;
  const suffix = quantSuffix(node.min, node.max) + (node.lazy ? '?' : '');
  if (!node.possessive) return child + suffix;
  return `(?=(?<g${node.js}>${child}${suffix}))\\k<g${node.js}>`;
}

function quantSuffix(min, max) {
  if (min === 0 && max === Infinity) return '*';
  if (min === 1 && max === Infinity) return '+';
  if (min === 0 && max === 1) return '?';
  if (max === Infinity) return `{${min},}`;
  if (min === max) return `{${min}}`;
  return `{${min},${max}}`;
}

const SYNTAX_CHARS = new Set([...'^$\\.*+?()[]{}|'].map((c) => c.codePointAt(0)));

function emitChar(cp) {
  if (SYNTAX_CHARS.has(cp)) return '\\' + String.fromCodePoint(cp);
  if (cp < 0x20 || cp === 0x7f) return '\\x' + cp.toString(16).padStart(2, '0');
  return String.fromCodePoint(cp);
}

function emitClassChar(cp) {
  const ch = String.fromCodePoint(cp);
  if (ch === ']' || ch === '\\' || ch === '^' || ch === '-') return '\\' + ch;
  if (cp < 0x20 || cp === 0x7f) return '\\x' + cp.toString(16).padStart(2, '0');
  return ch;
}

function itemFragment(item) {
  switch (item.k) {
    case 'char':
      return emitClassChar(item.cp);
    case 'range':
      return emitClassChar(item.a) + '-' + emitClassChar(item.b);
    case 'set':
      return SET_FRAGMENTS[item.set];
    case 'prop':
      return '\\p{' + item.name + '}';
    case 'items':
      return item.items.map(itemFragment).join('');
    default:
      throw regexError('unsupported character class item');
  }
}

/**
 * Compiles a class tree node to a JavaScript atom. Positive items union directly; a complemented item (\D,
 * [:^alpha:], \P{...}) unions as the complement, so a class of only complements is a negated class of their
 * union, a mixed class becomes an alternation, and a negated mixed class becomes lookaheads over one char.
 */
function compileClass(node) {
  const pos = [];
  const neg = [];
  for (const item of node.items) {
    if (item.k === 'negset') neg.push(SET_FRAGMENTS[item.set]);
    else if (item.k === 'prop' && item.neg) neg.push('\\p{' + item.name + '}');
    else if (item.k === 'negitems') neg.push(item.items.map(itemFragment).join(''));
    else pos.push(itemFragment(item));
  }
  if (neg.length === 0) return '[' + (node.negated ? '^' : '') + pos.join('') + ']';
  const union = neg.join('');
  if (pos.length === 0) return node.negated ? '[' + union + ']' : '[^' + union + ']';
  if (!node.negated) {
    const parts = ['[' + pos.join('') + ']', ...neg.map((n) => '[^' + n + ']')];
    return '(?:' + parts.join('|') + ')';
  }
  let out = '(?:';
  for (const n of neg) out += '(?=[' + n + '])';
  out += '(?![' + pos.join('') + '])[\\s\\S])';
  return out;
}
