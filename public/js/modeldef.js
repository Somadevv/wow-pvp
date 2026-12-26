// Character definitions: the JSON that says which files and animations make up each visual. No DOM, so it runs in tests.
// The format is described in assets/README.md. Nothing here (or in the game) knows the name of any model.
const plain = v => v && typeof v === 'object' && !Array.isArray(v);

/* objects merge key by key, lists and values replace, null removes */
export function merge(base, over) {
  if (!plain(over)) return over === undefined ? base : over;
  const out = plain(base) ? { ...base } : {};
  for (const [k, v] of Object.entries(over)) {
    if (k === '__proto__') continue;
    if (v === null) out[k] = null; else out[k] = merge(out[k], v);
  }
  return out;
}

/* read `path` (relative to definitions/) and everything it extends */
export async function loadDefinition(path, readJson, depth = 0) {
  const own = await readJson(path);
  if (!own.extends) return own;
  if (depth > 5) throw new Error(`${path}: "extends" goes round in circles`);
  const { extends: from, ...rest } = own;
  return merge(await loadDefinition(from, readJson, depth + 1), rest);
}

/* a definition with a vendor armour set and weapon skin applied */
export function dressedAs(def, armour, weapon) {
  return merge(merge(def, def.variants?.armour?.[armour] ?? {}), def.variants?.weapon?.[weapon] ?? {});
}

/* which special clip an ability plays: a name, null for none, undefined for the ordinary attack */
export function abilityClip(def, key) {
  if (!key) return undefined;
  if (def.abilities && Object.hasOwn(def.abilities, key)) return def.abilities[key];
  for (const [pattern, clip] of def.abilityPatterns ?? []) if (new RegExp(pattern, 'i').test(key)) return clip;
  return undefined;
}

const list = v => v == null ? [] : Array.isArray(v) ? v : [v];
/* every clip a definition can ask for, over all its variants */
export function clipNames(def) {
  const names = new Set();
  const walk = d => {
    for (const v of Object.values(d.animations ?? {})) for (const n of list(v)) names.add(n);
    for (const n of Object.values(d.abilities ?? {})) if (n) names.add(n);
    for (const [, n] of d.abilityPatterns ?? []) if (n) names.add(n);
    for (const group of Object.values(d.variants ?? {})) for (const v of Object.values(group ?? {})) if (v) walk(v);
  };
  walk(def);
  return names;
}

/* every file a definition (as worn) needs */
export function filesOf(def) {
  const files = new Set([def.model, ...list(def.animationsFrom)]);
  for (const a of Object.values(def.attachments ?? {})) if (a?.model) files.add(a.model);
  files.delete(undefined);
  return [...files];
}

/* asset paths stay inside assets/ */
export function safePath(path) {
  if (typeof path !== 'string' || /^([a-z]+:|\/)/i.test(path) || path.split(/[\\/]/).includes('..')) throw new Error(`not an asset path: ${path}`);
  return path;
}
