// Loading files from public/assets: glTF models, images and JSON, each fetched once.
import { parseGltf, skeletonOf, localOf, compose, mul4 } from './gltf.js';
import { safePath } from './modeldef.js';

export const browser = typeof createImageBitmap === 'function' && typeof fetch === 'function';
const root = new URL('../assets/', import.meta.url);
const cache = new Map();
const once = (key, make) => cache.get(key) ?? cache.set(key, make()).get(key);
export const forget = () => cache.clear(); // the previewer uses this to reload edited files

export const bytes = path => once('bytes:' + path, async () => {
  const res = await fetch(new URL(safePath(path), root), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
});
export const json = async path => JSON.parse(new TextDecoder().decode(await bytes(path)));
export const bitmap = (data, mime = 'image/png') => createImageBitmap(new Blob([data], { type: mime }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
export const image = path => once('image:' + path, async () => bitmap(await bytes(path), /\.jpe?g$/i.test(path) ? 'image/jpeg' : 'image/png'));

const srgb = v => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
/* a parsed model: its node tree, decoded images and meshes by name */
export const model = path => once('model:' + path, async () => {
  const folder = safePath(path).replace(/[^/]*$/, '');
  const g = await parseGltf(await bytes(path), uri => bytes(folder + decodeURIComponent(uri)));
  return prepare(g, path, browser ? await Promise.all(g.images.map(i => bitmap(i.bytes, i.mime))) : []);
});

export function prepare(g, path, images) {
  const { json: j, accessor } = g, skel = skeletonOf(g);
  /* joints by name, with their inverse bind matrices */
  const joints = new Map();
  for (const skin of j.skins ?? []) {
    const bind = skin.inverseBindMatrices === undefined ? null : accessor(skin.inverseBindMatrices);
    skin.joints.forEach((node, i) => {
      const name = skel.names[skel.at[node]];
      if (!joints.has(name)) joints.set(name, bind ? bind.slice(i * 16, i * 16 + 16) : compose([0, 0, 0, 0, 0, 0, 1, 1, 1, 1]));
    });
  }
  const world = [];
  skel.names.forEach((_, k) => {
    const local = compose(skel.rest, k * 10), p = skel.parents[k];
    world[k] = p < 0 ? local : mul4(world[p], local);
  });

  const material = i => {
    const pbr = j.materials?.[i]?.pbrMetallicRoughness ?? {};
    const texture = pbr.baseColorTexture?.index;
    const source = texture === undefined ? undefined : j.textures[texture].source;
    const factor = pbr.baseColorFactor ?? [1, 1, 1, 1];
    return { image: source ?? null, colour: factor.slice(0, 3).map(srgb) };
  };

  const meshes = new Map();
  j.nodes.forEach((node, i) => {
    if (node.mesh === undefined) return;
    const k = skel.at[i], skin = node.skin === undefined ? null : j.skins[node.skin];
    const skinNames = skin?.joints.map(n => skel.names[skel.at[n]]);
    const prims = j.meshes[node.mesh].primitives.filter(p => (p.mode ?? 4) === 4).map(p => {
      const read = a => p.attributes[a] === undefined ? null : accessor(p.attributes[a]);
      const prim = { pos: read('POSITION'), nrm: read('NORMAL'), uv: read('TEXCOORD_0'), joints: skin && read('JOINTS_0'), weights: skin && read('WEIGHTS_0'),
        index: p.indices === undefined ? null : accessor(p.indices), ...material(p.material) };
      prim.count = prim.index ? prim.index.length : prim.pos.length / 3;
      return prim;
    });
    /* where an unskinned mesh hangs: the nearest bone above it, and the transform from that bone */
    let bone = null, local = compose(localOf(node));
    if (!skin) {
      let up = skel.parents[k];
      while (up >= 0 && !joints.has(skel.names[up])) { local = mul4(compose(skel.rest, up * 10), local); up = skel.parents[up]; }
      if (up >= 0) bone = skel.names[up];
    }
    meshes.set(node.name ?? `node${i}`, { prims, skinNames, bone, local });
  });
  return { path, gltf: g, skel, joints, world, meshes, images, clipNames: (j.animations ?? []).map(a => a.name) };
}
