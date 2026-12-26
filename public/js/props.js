// Clutter models (KayKit, CC0: see assets/env/LICENSES.md), turned into the game's own vertex format:
// the colour atlas is sampled once per vertex, and every copy is baked into one static mesh.
import { parseGltf, skeletonOf, compose, mul4 } from './gltf.js';

const root = new URL('../assets/env/', import.meta.url);

async function load(name) {
  const res = await fetch(new URL(name + '.glb', root));
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const g = await parseGltf(new Uint8Array(await res.arrayBuffer())), { json: j, accessor } = g, skel = skeletonOf(g);
  const atlases = await Promise.all(g.images.map(async im => {
    const bmp = await createImageBitmap(new Blob([im.bytes], { type: im.mime }));
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, 256, 256);
    return x.getImageData(0, 0, 256, 256).data;
  }));
  const world = [];
  skel.names.forEach((_, k) => { const local = compose(skel.rest, k * 10), p = skel.parents[k]; world[k] = p < 0 ? local : mul4(world[p], local); });
  const out = [];
  j.nodes.forEach((node, i) => {
    if (node.mesh === undefined) return;
    const m = world[skel.at[i]];
    for (const p of j.meshes[node.mesh].primitives) {
      const pos = accessor(p.attributes.POSITION), nrm = accessor(p.attributes.NORMAL), uv = accessor(p.attributes.TEXCOORD_0);
      const index = p.indices === undefined ? null : accessor(p.indices);
      const atlas = atlases[j.textures[j.materials[p.material].pbrMetallicRoughness.baseColorTexture.index].source];
      for (let n = 0, count = index ? index.length : pos.length / 3; n < count; n++) {
        const v = index ? index[n] : n, x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
        const a = nrm[v * 3], b = nrm[v * 3 + 1], c = nrm[v * 3 + 2];
        const tx = Math.min(255, Math.max(0, uv[v * 2] * 256 | 0)), ty = Math.min(255, Math.max(0, uv[v * 2 + 1] * 256 | 0)), t = (ty * 256 + tx) * 4;
        const col = [atlas[t] / 255, atlas[t + 1] / 255, atlas[t + 2] / 255], grey = (col[0] + col[1] + col[2]) / 3;
        /* a touch richer and warmer than the atlas */
        out.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14],
          m[0] * a + m[4] * b + m[8] * c, m[1] * a + m[5] * b + m[9] * c, m[2] * a + m[6] * b + m[10] * c,
          ...col.map((q, k) => Math.max(0, (grey + (q - grey) * 1.3) * [1.02, .94, .88][k])));
      }
    }
  });
  return out;
}

export const loadProps = async names => Object.fromEntries(await Promise.all(names.map(async n => [n, await load(n)])));

/* append a copy of `prop` turned by `ry` to `out` */
export function place(out, prop, x, y, z, ry = 0, s = 1) {
  const c = Math.cos(ry), sn = Math.sin(ry);
  for (let i = 0; i < prop.length; i += 9) {
    const px = prop[i] * s, pz = prop[i + 2] * s, nx = prop[i + 3], nz = prop[i + 5];
    out.push(x + px * c + pz * sn, y + prop[i + 1] * s, z - px * sn + pz * c, nx * c + nz * sn, prop[i + 4], -nx * sn + nz * c, prop[i + 6], prop[i + 7], prop[i + 8]);
  }
}
