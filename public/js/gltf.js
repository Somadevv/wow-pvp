// A small glTF 2.0 reader and pose sampler: what skinned low-poly characters need. No DOM or WebGL, so it runs in tests.
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

const dataUri = uri => Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), c => c.charCodeAt(0));

/* .glb bytes, or .gltf JSON bytes; `load(uri)` fetches the files a .gltf points at */
export async function parseGltf(bytes, load) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let json, bin = null;
  if (u8.byteLength > 20 && view.getUint32(0, true) === 0x46546c67) {
    const len = view.getUint32(12, true);
    json = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + len)));
    if (u8.byteLength > 28 + len) bin = u8.subarray(28 + len, 28 + len + view.getUint32(20 + len, true));
  } else json = JSON.parse(new TextDecoder().decode(u8));
  const unsupported = (json.extensionsRequired ?? []).filter(e => /draco|meshopt|quantization|basisu/i.test(e));
  if (unsupported.length) throw new Error(`compressed glTF is not supported (${unsupported.join()}): export without compression`);
  const file = uri => uri.startsWith('data:') ? dataUri(uri) : load(uri);
  const buffers = await Promise.all((json.buffers ?? []).map(b => b.uri ? file(b.uri) : bin));
  const chunk = i => {
    const v = json.bufferViews[i];
    return buffers[v.buffer].subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
  };
  const images = await Promise.all((json.images ?? []).map(async im => ({
    name: im.uri && !im.uri.startsWith('data:') ? im.uri : im.name ?? '',
    mime: im.mimeType ?? (/\.jpe?g$/i.test(im.uri ?? '') ? 'image/jpeg' : 'image/png'),
    bytes: im.uri ? await file(im.uri) : chunk(im.bufferView),
  })));

  /* any accessor as a tightly packed array (copied, so alignment never matters) */
  function accessor(i) {
    const a = json.accessors[i], n = SIZES[a.type], Type = TYPES[a.componentType], out = new Type(a.count * n);
    if (a.sparse) throw new Error('sparse accessors are not supported');
    const data = chunk(a.bufferView), stride = json.bufferViews[a.bufferView].byteStride || n * Type.BYTES_PER_ELEMENT;
    const raw = new Uint8Array(out.buffer), row = n * Type.BYTES_PER_ELEMENT;
    for (let k = 0; k < a.count; k++) {
      const at = (a.byteOffset ?? 0) + k * stride;
      raw.set(data.subarray(at, at + row), k * row);
    }
    if (a.normalized) { const max = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType]; return Float32Array.from(out, v => Math.max(-1, v / max)); }
    return out;
  }
  return { json, accessor, images };
}

/* ---------- column-major 4x4 maths ---------- */
export function mul4(a, b, o = new Float32Array(16)) { // o = a * b (o must not be a or b)
  for (let c = 0; c < 16; c += 4) {
    const x = b[c], y = b[c + 1], z = b[c + 2], w = b[c + 3];
    o[c] = a[0] * x + a[4] * y + a[8] * z + a[12] * w; o[c + 1] = a[1] * x + a[5] * y + a[9] * z + a[13] * w;
    o[c + 2] = a[2] * x + a[6] * y + a[10] * z + a[14] * w; o[c + 3] = a[3] * x + a[7] * y + a[11] * z + a[15] * w;
  }
  return o;
}
/* translate * rotate(quaternion) * scale, reading ten numbers: t, q, s */
export function compose(p, at = 0, o = new Float32Array(16)) {
  const x = p[at + 3], y = p[at + 4], z = p[at + 5], w = p[at + 6], sx = p[at + 7], sy = p[at + 8], sz = p[at + 9];
  const l = 2 / (x * x + y * y + z * z + w * w || 1);
  o[0] = (1 - l * (y * y + z * z)) * sx; o[1] = l * (x * y + z * w) * sx; o[2] = l * (x * z - y * w) * sx; o[3] = 0;
  o[4] = l * (x * y - z * w) * sy; o[5] = (1 - l * (x * x + z * z)) * sy; o[6] = l * (y * z + x * w) * sy; o[7] = 0;
  o[8] = l * (x * z + y * w) * sz; o[9] = l * (y * z - x * w) * sz; o[10] = (1 - l * (x * x + y * y)) * sz; o[11] = 0;
  o[12] = p[at]; o[13] = p[at + 1]; o[14] = p[at + 2]; o[15] = 1;
  return o;
}
/* inverse of an affine matrix */
export function invert4(m) {
  const [a, b, c, , d, e, f, , g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C || 1;
  const o = new Float32Array([A, c * h - b * i, b * f - c * e, 0, B, a * i - c * g, c * d - a * f, 0, C, b * g - a * h, a * e - b * d, 0, 0, 0, 0, 1]);
  for (let k = 0; k < 11; k++) if (k % 4 !== 3) o[k] /= det;
  for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14]);
  return o;
}

/* ---------- skeleton and animation ---------- */
export function localOf(node) { // ten numbers: translation, rotation, scale
  const out = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1];
  if (node.matrix) {
    const m = node.matrix, s = [0, 4, 8].map(c => Math.hypot(m[c], m[c + 1], m[c + 2]) || 1);
    const r = (row, col) => m[col * 4 + row] / s[col];
    const t = r(0, 0) + r(1, 1) + r(2, 2);
    let q;
    if (t > 0) { const k = .5 / Math.sqrt(t + 1); q = [(r(2, 1) - r(1, 2)) * k, (r(0, 2) - r(2, 0)) * k, (r(1, 0) - r(0, 1)) * k, .25 / k]; }
    else {
      const i = r(0, 0) > r(1, 1) && r(0, 0) > r(2, 2) ? 0 : r(1, 1) > r(2, 2) ? 1 : 2, j = (i + 1) % 3, l = (i + 2) % 3;
      const k = 2 * Math.sqrt(1 + r(i, i) - r(j, j) - r(l, l));
      q = [0, 0, 0, (r(l, j) - r(j, l)) / k];
      q[i] = k / 4; q[j] = (r(j, i) + r(i, j)) / k; q[l] = (r(l, i) + r(i, l)) / k;
    }
    return [m[12], m[13], m[14], ...q, ...s];
  }
  if (node.translation) out.splice(0, 3, ...node.translation);
  if (node.rotation) out.splice(3, 4, ...node.rotation);
  if (node.scale) out.splice(7, 3, ...node.scale);
  return out;
}
/* a node tree as flat arrays: parents always come before children */
export function skeletonOf({ json }) {
  const parent = new Array(json.nodes.length).fill(-1);
  json.nodes.forEach((n, i) => n.children?.forEach(c => { parent[c] = i; }));
  const order = [], at = new Array(json.nodes.length).fill(-1);
  const visit = i => { if (at[i] >= 0) return; if (parent[i] >= 0) visit(parent[i]); at[i] = order.push(i) - 1; };
  json.nodes.forEach((_, i) => visit(i));
  const names = order.map(i => json.nodes[i].name ?? `node${i}`);
  const parents = Int16Array.from(order, i => parent[i] < 0 ? -1 : at[parent[i]]);
  const rest = new Float32Array(order.length * 10);
  order.forEach((i, k) => rest.set(localOf(json.nodes[i]), k * 10));
  return { names, parents, rest, order, at, index: Object.fromEntries(names.map((n, k) => [n, k])) };
}

/* clips bound to a skeleton by node name, so animations can come from another file with the same bones */
export function clipsOf({ json, accessor }, skeleton, wanted) {
  const clips = {};
  for (const a of json.animations ?? []) {
    if (wanted && !wanted.has(a.name)) continue;
    const tracks = [];
    let length = 0;
    for (const c of a.channels) {
      const node = skeleton.index[json.nodes[c.target.node]?.name ?? `node${c.target.node}`], path = c.target.path;
      if (node === undefined || !['translation', 'rotation', 'scale'].includes(path)) continue;
      const s = a.samplers[c.sampler], times = accessor(s.input), values = accessor(s.output);
      length = Math.max(length, times[times.length - 1]);
      tracks.push({ node, at: path === 'translation' ? 0 : path === 'rotation' ? 3 : 7, size: path === 'rotation' ? 4 : 3, times, values, cubic: s.interpolation === 'CUBICSPLINE', step: s.interpolation === 'STEP' });
    }
    clips[a.name] = { name: a.name, length: Math.max(length, .001), tracks };
  }
  return clips;
}

const q = [0, 0, 0, 0];
/* pose = lerp(pose, clip at time, weight); `mask[node]` scales the weight, so a layer can touch only the upper body */
export function applyClip(pose, clip, time, weight, mask) {
  if (!clip || weight <= .001) return pose;
  for (const tr of clip.tracks) {
    const w = mask ? weight * mask[tr.node] : weight;
    if (w <= 0) continue;
    const { times, values, size } = tr;
    let lo = 0, hi = times.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (times[mid] <= time) lo = mid; else hi = mid; }
    const span = times[hi] - times[lo];
    const k = span <= 0 ? 0 : Math.max(0, Math.min(1, (time - times[lo]) / span));
    const stride = tr.cubic ? size * 3 : size, mid = tr.cubic ? size : 0;
    const a = (tr.step && k >= 1 ? hi : lo) * stride + mid, b = (tr.step ? (k >= 1 ? hi : lo) : hi) * stride + mid;
    let dot = 0;
    if (size === 4) for (let i = 0; i < 4; i++) dot += values[a + i] * values[b + i];
    const sign = dot < 0 ? -1 : 1;
    for (let i = 0; i < size; i++) q[i] = values[a + i] + (values[b + i] * sign - values[a + i]) * k;
    const at = tr.node * 10 + tr.at;
    if (size === 4) blendQuat(pose, at, q, 0, w);
    else for (let i = 0; i < size; i++) pose[at + i] += (q[i] - pose[at + i]) * w;
  }
  return pose;
}
function blendQuat(pose, at, from, off, w) {
  const sign = pose[at] * from[off] + pose[at + 1] * from[off + 1] + pose[at + 2] * from[off + 2] + pose[at + 3] * from[off + 3] < 0 ? -1 : 1;
  let len = 0;
  for (let i = 0; i < 4; i++) { const v = pose[at + i] + (from[off + i] * sign - pose[at + i]) * w; pose[at + i] = v; len += v * v; }
  len = 1 / Math.sqrt(len || 1);
  for (let i = 0; i < 4; i++) pose[at + i] *= len;
}
/* pose = lerp(pose, other, weight), node by node */
export function blendPose(pose, other, weight) {
  for (let at = 0; at < pose.length; at += 10) {
    for (const i of [0, 1, 2, 7, 8, 9]) pose[at + i] += (other[at + i] - pose[at + i]) * weight;
    blendQuat(pose, at + 3, other, at + 3, weight);
  }
  return pose;
}
