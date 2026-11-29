# L56-walk

The builtin `walk(f)`: a bottom-up rebuild of the input — every child is walked first, then `f` runs on the
rebuilt value, at every node, leaves and root alike. Main file `src/builtins/walk.js`; it registers the `gen`
builtin walk/1. Parents: L12-call (landed), L08-collections. Weight 2, layer builtins.

## The definition

jq defines walk in jq itself (src/builtin.jq):

```
def walk(f): def _walk: if type == "object" then map_values(_walk)
                        elif type == "array" then map(_walk)
                        else . end | f;
             _walk;
```

The leaf is that definition written natively, standing on its landed parents alone (the closure convention of
L12, `entriesOf` of L07), because `map_values` is a later leaf (L29). The two container cases keep exactly the
shapes jq's def gives them:

- **Arrays, as `map` builds them.** Every output of the walk of each element is collected into the new array,
  in order: an element multiplies when `f` multiplies its walk, and drops out when `f` yields nothing for it.
  An error anywhere in an element's walk raises the whole construction, so a failing walk yields nothing.
- **Objects, as `map_values` (`.[] |= _walk`) builds them.** For each key only the **first** output of the
  child's walk is taken; the remaining outputs are never pulled, so an error sitting behind a first output
  never surfaces (`{"a":1} | walk(if type == "number" then (., error) else . end)` is `{"a":1}`). A child whose
  walk yields nothing loses its key.
- **Scalars** stand as they are, and then — like every node — go through `f`.

`f` sees each node once, children before parents, and sees the **rebuilt** container: a value whose type `f`
changes is not walked again. The outputs of `f` at the root are walk's outputs, so a multi-output `f`
multiplies the result (`1 | walk(., 99)` is `1`, `99`). The input is never mutated; both containers are built
new, and keys keep their order.
