// Jointed, lofted character models with procedural animation (two-bone IK for arms and legs).
import { gl, tri, quad, mesh, draw, model, mul } from './gl.js';

/* ================= small vector / matrix kit ================= */
const TAU = Math.PI * 2;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, k) => a + (b - a) * k;
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = k => { k = clamp(k); return k * k * (3 - 2 * k); };
const approach = (cur, to, rate, dt) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
const mat = (x, y, z, o) => new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1]);
const apply = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
/* translate * yaw * pitch * roll */
function frame(pos, yaw = 0, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  return mat([cy * cr + sy * sp * sr, cp * sr, -sy * cr + cy * sp * sr],
    [-cy * sr + sy * sp * cr, cp * cr, sy * sr + cy * sp * cr],
    [sy * cp, -sp, cy * cp], pos);
}
/* frame whose +y runs along `up`, with +z as close to `fwd` as possible */
function aim(pos, up, fwd) {
  const y = norm(up);
  let z = mad(fwd, y, -dot(fwd, y));
  if (Math.hypot(z[0], z[1], z[2]) < 1e-3) z = mad([0, 1, 0], y, -y[1]);
  z = norm(z);
  return mat(cross(y, z), y, z, pos);
}
/* segment meshes hang down -y from their joint */
const limb = (from, to, fwd) => aim(from, sub(from, to), fwd);
/* two-bone IK: returns [middle joint, end] with the joint bent towards `pole` */
function ik(root, target, l1, l2, pole) {
  let d = sub(target, root);
  const dist = clamp(Math.hypot(d[0], d[1], d[2]), Math.abs(l1 - l2) + .02, l1 + l2 - .005);
  d = norm(d);
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const side = norm(mad(pole, d, -dot(pole, d)));
  return [mad(mad(root, d, a), side, h), mad(root, d, dist)];
}

/* ================= shape builders ================= */
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
/* loft of elliptical rings [y, rx, rz, cz, colour, cx] from bottom to top */
function loft(o, rings, n, col, x = 0, z = 0, a0 = 0, a1 = TAU) {
  const full = a1 - a0 > TAU - .01, rot = full ? Math.PI / n : 0;
  const pt = (r, i) => { const a = a0 + rot + (a1 - a0) * i / n; return [x + (r[5] || 0) + Math.sin(a) * r[1], r[0], z + (r[3] || 0) + Math.cos(a) * r[2]]; };
  for (let k = 0; k < rings.length - 1; k++) {
    const lo = rings[k], hi = rings[k + 1], c = hi[4] || col;
    for (let i = 0; i < n; i++) quad(o, pt(lo, i), pt(lo, i + 1), pt(hi, i + 1), pt(hi, i), i % 2 ? c : shade(c, .9));
  }
  if (!full) return;
  for (const [r, c] of [[rings[0], rings[1][4] || col], [rings[rings.length - 1], rings[rings.length - 1][4] || col]])
    for (let i = 0; i < n; i++) tri(o, [x + (r[5] || 0), r[0], z + (r[3] || 0)], pt(r, i), pt(r, i + 1), c);
}
/* a faceted spike from a to b */
function spike(o, a, b, r, col, n = 5) {
  const d = norm(sub(b, a)), u = norm(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), v = cross(d, u);
  const p = i => mad(mad(a, u, Math.cos(i / n * TAU) * r), v, Math.sin(i / n * TAU) * r);
  for (let i = 0; i < n; i++) { tri(o, p(i), p(i + 1), b, i % 2 ? col : shade(col, .8)); tri(o, a, p(i + 1), p(i), shade(col, .7)); }
}
/* faceted double pyramid */
function gem(o, c, rx, ry, rz, col, n = 6) {
  const p = i => [c[0] + Math.sin(i / n * TAU) * rx, c[1], c[2] + Math.cos(i / n * TAU) * rz];
  for (const s of [1, -1]) for (let i = 0; i < n; i++) tri(o, p(i), p(i + 1), [c[0], c[1] + ry * s, c[2]], i % 2 ? col : shade(col, .82));
}
const build = f => { const t = []; f(t); return mesh(t); };
/* rebuilt every frame: capes, scarves and skirts */
function cloth() {
  const data = [];
  let me = null;
  return {
    data,
    me: () => me,
    flush() {
      if (!me) me = mesh(data);
      else { gl.bindBuffer(gl.ARRAY_BUFFER, me.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW); me.n = data.length / 9; }
      return me;
    },
  };
}
/* double-sided quad, faces pushed apart so they never z-fight */
function sheet(o, a, b, c, d, front, back) {
  const n = norm(cross(sub(b, a), sub(d, a)));
  const push = (p, k) => mad(p, n, k);
  quad(o, push(a, .012), push(b, .012), push(c, .012), push(d, .012), front);
  quad(o, push(d, -.012), push(c, -.012), push(b, -.012), push(a, -.012), back);
}

/* ================= the characters ================= */
const UA = .5, FA = .5, TH = .66, SH = .66, ANKLE = .16;

function rimecaller(set = {}) {
  let robe = [.14, .21, .52], robe2 = [.09, .12, .32], teal = [.1, .52, .68], silver = [.72, .82, .95], ice = [.55, .93, 1],
    white = [.88, .97, 1], skin = [.62, .7, .86], leather = [.2, .15, .22], wood = [.55, .5, .58], hair = [.86, .92, 1];
  ({ robe = robe, robe2 = robe2, teal = teal, silver = silver, ice = ice, hair = hair, wood = wood } = set.pal || {});
  const pelvis = build(o => {
    loft(o, [[-.2, .25, .2], [.02, .29, .23], [.2, .25, .19]], 10, robe2);
    loft(o, [[.04, .31, .25], [.19, .28, .22]], 12, silver);
    gem(o, [0, .11, .27], .09, .14, .05, teal);
  });
  const torso = build(o => {
    loft(o, [[.14, .23, .18], [.34, .22, .17], [.64, .34, .24, .02], [.9, .42, .25], [1.04, .34, .2], [1.12, .14, .13]], 12, robe);
    /* crossed stole and swept-back shoulder blades */
    for (const s of [-1, 1]) {
      quad(o, [s * .3, 1.0, .235], [s * .14, 1.04, .245], [s * -.1, .22, .2], [s * .04, .22, .2], teal);
      spike(o, [s * .17, 1.03, -.05], [s * .36, 1.52, -.3], .12, silver, 4);
      spike(o, [s * .07, 1.05, -.14], [s * .14, 1.47, -.42], .1, teal, 4);
    }
    loft(o, [[.93, .3, .25, -.02], [1.08, .25, .23, -.02], [1.16, .19, .18, -.02]], 10, silver);
    loft(o, [[1.02, .28, .24, -.04], [1.34, .36, .3, -.12]], 9, robe2, 0, 0, Math.PI * .55, Math.PI * 1.45);
  });
  const torsoGlow = build(o => { gem(o, [0, .78, .285], .09, .15, .07, ice); gem(o, [0, 1.0, .25], .035, .06, .03, white); });
  const head = build(o => {
    loft(o, [[0, .09, .09], [.14, .09, .09]], 8, skin);
    loft(o, [[.11, .07, .08, .04], [.2, .15, .16, .02], [.34, .18, .18], [.5, .15, .16, -.01], [.57, .08, .1, -.02]], 10, skin);
    loft(o, [[.11, .1, .12, .045], [.22, .17, .185, .02], [.29, .185, .19, .005]], 10, robe2);
    loft(o, [[.4, .2, .2, -.05], [.5, .2, .21, -.04], [.62, .11, .13, -.07]], 10, hair);
    for (const [x, y, len] of [[-.14, .46, .5], [.14, .46, .5], [0, .55, .62], [-.08, .3, .55], [.08, .3, .55]])
      spike(o, [x, y, -.12], [x * 1.9, y - .14 + (y > .5 ? .2 : 0), -.12 - len], .08, hair, 4);
    loft(o, [[.4, .2, .2], [.45, .2, .2]], 12, silver);
  });
  const headGlow = build(o => {
    for (const s of [-1, 1]) {
      gem(o, [s * .07, .345, .178], .045, .02, .02, white, 4);
      spike(o, [s * .17, .43, .06], [s * .3, .74, -.14], .045, ice, 4);
      spike(o, [s * .18, .42, -.02], [s * .38, .57, -.26], .035, ice, 4);
    }
    gem(o, [0, .44, .2], .035, .08, .03, ice);
  });
  const upperArm = s => build(o => {
    loft(o, [[-UA - .02, .095, .095], [-.2, .11, .11], [.04, .13, .13]], 8, robe);
    loft(o, [[-.12, .2, .2, 0, silver, s * .05], [.04, .21, .22, 0, teal, s * .05], [.17, .11, .14, 0, teal, s * .02]], 9, teal);
    for (const [z, h] of [[.08, .3], [-.07, .42]]) spike(o, [s * .12, .08, z], [s * .34, h, z * 1.8], .06, white, 4);
  });
  const foreArm = build(o => {
    loft(o, [[-.44, .19, .19, -.02, silver], [-.36, .17, .17, -.01, silver], [-.12, .1, .1, 0, robe], [.03, .1, .1, 0, robe]], 9, robe);
    loft(o, [[-.63, .04, .05], [-.55, .07, .075], [-.45, .06, .065]], 7, skin);
    spike(o, [0, -.5, .05], [0, -.62, .12], .026, skin, 4);
  });
  const thigh = build(o => loft(o, [[-TH, .1, .1], [-.3, .13, .13], [.03, .15, .15]], 8, robe2));
  const shin = build(o => {
    loft(o, [[-SH + .02, .085, .09], [-.3, .11, .12], [-.1, .13, .14, 0, silver], [.02, .1, .11, 0, leather]], 8, leather);
    loft(o, [[-SH - ANKLE, .11, .19, .08], [-SH - .06, .11, .18, .06], [-SH + .06, .09, .1]], 8, leather);
    spike(o, [0, -SH - .1, .2], [0, -SH - .02, .38], .065, silver, 4);
  });
  const weapon = build(o => {
    loft(o, [[-1.3, .03, .03], [-.6, .055, .055, .02], [.1, .06, .06, -.02], [.8, .05, .05, .02], [1.28, .075, .075]], 6, wood);
    for (const y of [-.14, .12]) loft(o, [[y, .075, .075], [y + .07, .075, .075]], 8, silver);
    spike(o, [0, -1.27, 0], [0, -1.46, 0], .05, silver, 4);
    for (const s of [-1, 1]) {
      spike(o, [0, 1.2, 0], [s * .3, 1.5, 0], .08, silver, 4);
      spike(o, [s * .27, 1.45, 0], [s * .2, 1.92, 0], .065, silver, 4);
      spike(o, [s * .25, 1.46, 0], [s * .48, 1.62, 0], .045, white, 4);
    }
  });
  const weaponGlow = build(o => { gem(o, [0, 1.62, 0], .13, .26, .13, ice); gem(o, [0, 1.62, 0], .06, .34, .06, white, 4); });
  const orb = build(o => { gem(o, [0, 0, 0], .15, .2, .15, ice); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; spike(o, [0, 0, 0], [Math.sin(a) * .3, Math.cos(a * 2) * .12, Math.cos(a) * .3], .04, white, 3); } });
  const halo = build(o => { for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; gem(o, [Math.sin(a) * .82, (i % 2) * .22, Math.cos(a) * .82], .055, .17, .055, ice, 4); } });
  return wear(set, { robe, robe2, teal, silver, ice, white, skin, hair }, {
    kind: 'mage', scale: 1.02, hip: 1.36, crouch: .04, chest: 1.02, shoulder: .44, hipW: .15, pelvis, torso, torsoGlow, head, headGlow,
    upperL: upperArm(1), upperR: upperArm(-1), foreL: foreArm, foreR: foreArm, thigh, shin, weapon, weaponGlow, orb, halo,
    cape: { top: .4, bottom: .72, len: 1.75, z: -.3, cols: 6, strips: [0], outer: [.09, .14, .36], inner: [.14, .42, .6], edge: white },
    skirt: { out: robe, in: robe2, trim: silver, hem: teal },
  });
}

function ironsworn(set = {}) {
  let iron = [.34, .36, .41], dark = [.17, .17, .21], edge = [.62, .6, .57], bronze = [.68, .47, .2], red = [.56, .07, .06],
    ember = [1, .46, .08], hot = [1, .8, .3], leather = [.27, .17, .11], fur = [.3, .23, .18], steel = [.62, .65, .72];
  ({ iron = iron, dark = dark, edge = edge, bronze = bronze, red = red, ember = ember, leather = leather, fur = fur } = set.pal || {});
  const pelvis = build(o => {
    loft(o, [[-.22, .25, .2], [0, .34, .26], [.18, .3, .23]], 10, dark);
    loft(o, [[.03, .37, .29], [.19, .34, .27]], 12, leather);
    gem(o, [0, .11, .31], .12, .13, .06, bronze);
    for (const s of [-1, 1]) loft(o, [[-.34, .15, .2, 0, edge, s * .31], [-.27, .15, .2, 0, edge, s * .31], [.04, .12, .19, 0, iron, s * .26], [.12, .08, .14, 0, iron, s * .22]], 7, iron);
  });
  const torso = build(o => {
    loft(o, [[.14, .27, .22], [.34, .29, .23, 0, leather], [.48, .34, .27, .02, dark], [.74, .52, .36, .05, iron], [.98, .58, .34, .02, iron], [1.14, .4, .26, 0, iron], [1.22, .2, .18, 0, dark]], 12, iron);
    for (let i = 0; i < 2; i++) loft(o, [[.27 + i * .14, .31 + i * .02, .25 + i * .02, .02], [.33 + i * .14, .33 + i * .02, .27 + i * .02, .02]], 12, edge);
    spike(o, [0, .86, .38], [0, .46, .29], .09, edge, 4);
    for (const s of [-1, 1]) quad(o, [s * .5, 1.02, .28], [s * .4, 1.1, .29], [s * .06, .72, .425], [s * .12, .66, .41], bronze);
    /* fur mantle */
    loft(o, [[.98, .5, .34, -.08], [1.12, .46, .34, -.1], [1.24, .24, .22, -.04]], 14, fur);
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * (.45 + i / 10 * 1.1), s = Math.sin(a), c = Math.cos(a);
      spike(o, [s * .38, 1.12, c * .28 - .08], [s * (.64 + (i % 2) * .09), .98 + (i % 3) * .1, c * .52 - .1], .09, i % 2 ? fur : shade(fur, 1.3), 4);
    }
  });
  const torsoGlow = build(o => { gem(o, [0, .9, .405], .08, .12, .05, ember); for (const s of [-1, 1]) spike(o, [s * .1, .86, .39], [s * .27, .96, .34], .022, ember, 4); });
  const head = build(o => {
    loft(o, [[0, .14, .14], [.14, .14, .14]], 8, dark);
    loft(o, [[.07, .15, .18, .05, iron], [.19, .22, .24, .02, iron], [.37, .23, .24, 0, iron], [.53, .18, .2, -.02, iron], [.62, .07, .09, -.04, iron]], 8, iron);
    loft(o, [[.34, .245, .265, .005], [.4, .242, .262, .005]], 8, edge);
    spike(o, [0, .35, .27], [0, .08, .25], .05, edge, 4);
    for (let i = 0; i < 6; i++) { const z = .16 - i * .09, y = .57 - i * i * .008; spike(o, [0, y - .04, z], [0, y + .22 - i * .006, z - .17], .065, i % 2 ? red : shade(red, 1.4), 4); }
    for (const s of [-1, 1]) { spike(o, [s * .19, .36, -.02], [s * .4, .5, -.1], .08, bronze); spike(o, [s * .38, .48, -.09], [s * .42, .76, -.06], .055, bronze); }
  });
  const headGlow = build(o => {
    for (const s of [-1, 1]) quad(o, [s * .03, .285, .272], [s * .165, .31, .235], [s * .165, .345, .238], [s * .03, .32, .276], ember);
    for (const x of [-.07, 0, .07]) spike(o, [x, .14, .235], [x, .22, .255], .014, ember, 3);
  });
  const foreArm = build(o => {
    loft(o, [[-.46, .11, .11, 0, edge], [-.4, .15, .15, 0, edge], [-.14, .17, .17, 0, iron], [-.08, .13, .13, 0, edge], [.04, .12, .12, 0, dark]], 8, iron);
    loft(o, [[-.66, .09, .1], [-.52, .13, .14], [-.44, .1, .1]], 7, dark);
    spike(o, [0, -.06, -.1], [0, .1, -.34], .075, edge, 4);
  });
  /* asymmetric pauldrons: a huge layered one on the off-hand side */
  const upper = (s, big) => build(o => {
    loft(o, [[-UA - .02, .11, .11], [-.22, .15, .15], [.02, .16, .16]], 8, dark);
    const k = big ? 1.28 : 1, x = s * .07;
    for (let i = 0; i < (big ? 3 : 2); i++) {
      const y = -.17 + i * .11, r = (.27 - i * .03) * k;
      loft(o, [[y - .05, r * 1.05, r * 1.08, 0, bronze, x], [y, r, r * 1.05, 0, bronze, x], [y + .13, r * .7, r * .78, 0, iron, x * .8]], 10, iron);
    }
    loft(o, [[.1 * k, .19 * k, .21 * k, 0, iron, x], [.24 * k, .07, .09, 0, edge, x]], 10, iron);
    if (big) for (const [z, h] of [[.16, .42], [-.02, .58], [-.19, .44]]) spike(o, [s * .17, .12, z], [s * .46, h, z * 1.7], .08, edge);
    else spike(o, [s * .12, .14, 0], [s * .34, .34, -.05], .07, edge);
  });
  const thigh = build(o => {
    loft(o, [[-TH, .12, .13], [-.3, .18, .18], [.04, .2, .2]], 9, dark);
    loft(o, [[-.54, .15, .16, .025], [-.28, .2, .2, .025], [-.06, .2, .19, .01]], 7, iron, 0, 0, -1.9, 1.9);
  });
  const shin = build(o => {
    loft(o, [[-SH + .02, .13, .14], [-.46, .14, .15, 0, edge], [-.2, .18, .19, 0, iron], [.0, .14, .15, 0, iron]], 8, iron);
    gem(o, [0, -.02, .14], .12, .17, .1, bronze);
    loft(o, [[-SH - ANKLE, .17, .27, .09, dark], [-SH - .04, .16, .25, .07, iron], [-SH + .1, .13, .14, 0, edge]], 8, iron);
  });
  /* two-handed cleaver-axe, blade towards +z */
  const weapon = build(o => {
    loft(o, [[-.62, .05, .05], [1.55, .058, .058]], 7, leather);
    for (const y of [-.6, -.36, .16, .92]) loft(o, [[y, .08, .08], [y + .08, .08, .08]], 8, bronze);
    spike(o, [0, -.6, 0], [0, -.82, 0], .075, edge, 4);
    const outline = [[.95, .08], [.78, .48], [1.0, .62], [1.34, .66], [1.66, .58], [1.9, .36], [1.62, .08]];
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length];
      for (const s of [-1, 1]) tri(o, [s * .07, 1.3, .2], [s * .012, a[0], a[1]], [s * .012, b[0], b[1]], i > 0 && i < 6 ? steel : iron);
    }
    spike(o, [0, 1.28, -.02], [0, 1.4, -.46], .12, iron, 4);
    spike(o, [0, 1.52, 0], [0, 2.02, 0], .085, steel, 4);
  });
  const weaponGlow = build(o => {
    const rim = [[.78, .48], [1.0, .62], [1.34, .66], [1.66, .58], [1.9, .36]];
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) quad(o, [s * .026, rim[i][0], rim[i][1] - .07], [s * .016, rim[i][0], rim[i][1] + .025], [s * .016, rim[i + 1][0], rim[i + 1][1] + .025], [s * .026, rim[i + 1][0], rim[i + 1][1] - .07], ember);
    for (const s of [-1, 1]) gem(o, [s * .072, 1.3, .2], .02, .13, .06, hot, 4);
  });
  return wear(set, { iron, dark, edge, bronze, red, ember, hot, leather, fur }, {
    kind: 'warrior', scale: 1.08, hip: 1.33, crouch: .12, chest: 1.08, shoulder: .6, hipW: .21, pelvis, torso, torsoGlow, head, headGlow,
    upperL: upper(1, true), upperR: upper(-1, false), foreL: foreArm, foreR: foreArm, thigh, shin, weapon, weaponGlow,
    cape: { top: .42, bottom: .6, len: 1.7, z: -.34, cols: 6, strips: [0], outer: [.8, .12, .09], inner: [.4, .07, .06], edge: bronze },
    tabard: { out: red, trim: bronze },
  });
}

function rogue(set = {}) {
  let hide = [.36, .3, .4], black = [.2, .19, .26], plum = [.56, .18, .5], strap = [.56, .37, .2], brass = [.72, .58, .28],
    venom = [.55, 1, .25], pale = [.85, 1, .6], skin = [.62, .45, .36], steel = [.66, .7, .76];
  ({ hide = hide, black = black, plum = plum, strap = strap, brass = brass, venom = venom } = set.pal || {});
  const pelvis = build(o => {
    loft(o, [[-.18, .22, .18], [.02, .27, .21], [.2, .22, .17]], 9, black);
    loft(o, [[.04, .29, .23], [.14, .27, .215]], 10, strap);
    gem(o, [0, .09, .25], .07, .09, .04, brass);
    for (const s of [-1, 1]) loft(o, [[-.14, .08, .11, -.02, strap, s * .28], [.07, .09, .12, -.02, strap, s * .27]], 6, strap);
  });
  const torso = build(o => {
    loft(o, [[.14, .21, .17], [.34, .2, .16, 0, black], [.6, .3, .22, .02, hide], [.86, .39, .23, 0, hide], [1.02, .32, .19, 0, hide], [1.1, .13, .12, 0, black]], 10, hide);
    quad(o, [.3, .98, .215], [.19, 1.04, .22], [-.22, .3, .19], [-.12, .25, .19], strap);
    quad(o, [-.19, 1.04, .22], [-.3, .98, .215], [.12, .25, .19], [.22, .3, .19], strap);
    for (const k of [.3, .5, .7]) gem(o, [lerp(-.14, .22, k), lerp(.28, .99, k), .245], .025, .04, .025, brass, 4);
    /* scarf wrapped round the neck */
    loft(o, [[.94, .24, .23, .01], [1.06, .27, .26, .02], [1.18, .17, .17]], 9, plum);
    /* spare knives on the back */
    for (const s of [-1, 1]) spike(o, [s * .06, .5, -.22], [s * .3, 1.2, -.27], .05, black, 4);
  });
  const torsoGlow = build(o => { for (const i of [0, 1, 2]) gem(o, [-.17 + i * .055, .42 + i * .11, .23], .022, .05, .022, venom, 4); });
  const head = build(o => {
    loft(o, [[0, .09, .09], [.16, .09, .09]], 7, skin);
    loft(o, [[.11, .08, .09, .03], [.22, .15, .16, .01], [.38, .16, .16], [.48, .09, .1]], 9, skin);
    loft(o, [[.1, .1, .12, .04], [.22, .165, .175, .012], [.3, .17, .175]], 9, black);
    /* deep hood with a drooping peak */
    loft(o, [[.14, .2, .2, -.02], [.36, .235, .24, -.02]], 10, plum, 0, 0, .75, TAU - .75);
    loft(o, [[.36, .235, .24, -.02], [.44, .23, .27, .02], [.58, .16, .2, -.04], [.66, .05, .07, -.12]], 10, plum);
    loft(o, [[.4, .2, .21, .04], [.44, .235, .275, .03]], 10, black);
    spike(o, [0, .55, -.12], [0, .42, -.55], .13, plum, 5);
  });
  const headGlow = build(o => { for (const s of [-1, 1]) spike(o, [s * .025, .34, .178], [s * .13, .375, .135], .022, venom, 4); });
  const upper = (s, guard) => build(o => {
    loft(o, [[-UA - .02, .08, .08], [-.22, .11, .11], [.03, .12, .12]], 7, black);
    if (guard) {
      for (let i = 0; i < 3; i++) loft(o, [[-.14 + i * .09, .2 - i * .025, .2 - i * .025, 0, strap, s * .04], [-.04 + i * .09, .14 - i * .025, .15 - i * .025, 0, hide, s * .03]], 8, hide);
      spike(o, [s * .1, .1, 0], [s * .34, .24, -.08], .06, steel, 4);
    } else loft(o, [[-.1, .15, .15], [.12, .09, .1]], 8, hide);
  });
  const foreArm = build(o => {
    loft(o, [[-.45, .085, .085, 0, strap], [-.36, .1, .1, 0, black], [-.1, .12, .12, 0, strap], [.03, .085, .085, 0, black]], 7, black);
    loft(o, [[-.6, .06, .07], [-.5, .085, .09], [-.43, .07, .07]], 6, black);
    spike(o, [0, -.14, -.08], [0, .06, -.24], .045, steel, 4);
  });
  const thigh = build(o => {
    loft(o, [[-TH, .085, .09], [-.3, .125, .13], [.03, .145, .145]], 8, black);
    loft(o, [[-.36, .14, .145], [-.28, .145, .15]], 8, strap);
  });
  const shin = build(o => {
    loft(o, [[-SH + .02, .075, .08], [-.34, .1, .11, 0, hide], [-.12, .12, .13, 0, hide], [.02, .09, .1, 0, black]], 8, hide);
    for (const y of [-.5, -.34, -.18]) loft(o, [[y, .11, .12], [y + .035, .112, .122]], 8, strap);
    loft(o, [[-SH - ANKLE, .09, .2, .08], [-SH - .08, .09, .19, .07], [-SH + .06, .08, .09]], 7, black);
  });
  const weapon = build(o => {
    loft(o, [[-.16, .045, .045], [.12, .04, .04]], 6, strap);
    gem(o, [0, -.19, 0], .06, .07, .06, brass, 4);
    for (const s of [-1, 1]) spike(o, [0, .14, 0], [0, .24, s * .2], .05, brass, 4);
    const front = [[.14, .08], [.42, .12], [.66, .09], [.92, -.1]], rear = [[.14, -.06], [.42, -.04], [.66, -.09], [.92, -.1]];
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) quad(o, [s * .035, rear[i][0], rear[i][1]], [s * .006, front[i][0], front[i][1]], [s * .006, front[i + 1][0], front[i + 1][1]], [s * .035, rear[i + 1][0], rear[i + 1][1]], steel);
  });
  const weaponGlow = build(o => {
    const e = [[.16, .082], [.42, .122], [.66, .092], [.92, -.1]];
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) quad(o, [s * .018, e[i][0], e[i][1] - .035], [s * .009, e[i][0], e[i][1] + .012], [s * .009, e[i + 1][0], e[i + 1][1] + .012], [s * .018, e[i + 1][0], e[i + 1][1] - .035], venom);
    gem(o, [0, .15, 0], .055, .045, .055, pale, 4);
  });
  return wear(set, { hide, black, plum, strap, brass, venom, skin, steel }, {
    kind: 'rogue', scale: .99, hip: 1.31, crouch: .2, chest: 1.0, shoulder: .42, hipW: .15, pelvis, torso, torsoGlow, head, headGlow,
    upperL: upper(1, true), upperR: upper(-1, false), foreL: foreArm, foreR: foreArm, thigh, shin, weapon, weaponGlow,
    cape: { top: .09, bottom: .13, len: 1.45, z: -.26, cols: 2, strips: [-.13, .13], outer: plum, inner: shade(plum, .7), edge: venom },
  });
}

const makers = { rimecaller, ironsworn, rogue, druid };
const rigs = {};
/* one rig per class and armour set, built the first time it is worn */
function rigOf(cls, armour) {
  const set = setFor(cls, armour), key = set ? cls + '|' + armour : cls;
  if (rigs[key]) return rigs[key];
  const rig = (makers[cls] || ironsworn)(set || undefined);
  rig.who = Object.hasOwn(makers, cls) ? cls : 'ironsworn';
  return (rigs[key] = rig);
}

/* ---------- the druid: a thorn warden in a mantle of leaves, with a seed-lantern staff ---------- */
function druid(set = {}) {
  let bark = [.3, .2, .12], barkD = [.18, .12, .08], moss = [.23, .42, .16], leaf = [.34, .62, .2], leafL = [.62, .82, .28], amber = [1, .66, .16],
    sap = [.55, 1, .45], skin = [.55, .38, .26], horn = [.86, .76, .56], clay = [.5, .26, .13], cream = [.82, .72, .5];
  ({ bark = bark, barkD = barkD, moss = moss, leaf = leaf, leafL = leafL, amber = amber, clay = clay, horn = horn } = set.pal || {});
  /* a flat pointed leaf from a towards b */
  const blade = (o, a, b, w, col) => {
    const d = sub(b, a), side = mad([0, 0, 0], norm(cross(d, [a[0], .2, a[2] || .3])), w), mid = mad(a, d, .45);
    sheet(o, a, add(mid, side), b, sub(mid, side), col, shade(col, .7));
  };
  const pelvis = build(o => {
    loft(o, [[-.2, .24, .2], [.02, .29, .23], [.2, .24, .19]], 9, barkD);
    loft(o, [[.05, .31, .25], [.17, .28, .22]], 10, clay);
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; blade(o, [Math.sin(a) * .29, .09, Math.cos(a) * .23], [Math.sin(a) * .5, -.34 - (i % 2) * .12, Math.cos(a) * .42], .11, i % 2 ? moss : leaf); }
  });
  const torso = build(o => {
    loft(o, [[.14, .22, .17], [.36, .22, .18, 0, bark], [.66, .34, .24, .02, clay], [.9, .41, .24, 0, clay], [1.04, .33, .2, 0, bark], [1.13, .13, .12, 0, skin]], 10, bark);
    for (const x of [-.12, .12]) spike(o, [x, .2, .2], [x * 2.4, .98, .24], .045, cream, 4);
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU, sn = Math.sin(a), c = Math.cos(a);
      blade(o, [sn * .26, 1.1, c * .18], [sn * (.6 + (i % 3) * .05), .82 - (i % 2) * .14 - (c < 0 ? .2 : 0), c * (c < 0 ? .5 : .36)], .13, [moss, leaf, leafL][i % 3]);
    }
  });
  const torsoGlow = build(o => { gem(o, [0, .8, .28], .07, .11, .05, amber); for (const x of [-.17, .17]) gem(o, [x, .93, .24], .03, .05, .03, sap, 4); });
  const head = build(o => {
    loft(o, [[0, .09, .09], [.15, .09, .09]], 7, skin);
    loft(o, [[.12, .08, .09, .03], [.22, .15, .16, .01], [.36, .17, .17], [.5, .13, .14, -.01], [.57, .06, .08, -.02]], 9, skin);
    loft(o, [[.34, .185, .2, -.035], [.5, .19, .2, -.04], [.63, .09, .11, -.07]], 9, barkD);
    for (let i = 0; i < 5; i++) spike(o, [(i - 2) * .05, .2, .12], [(i - 2) * .09, -.06 - (2 - Math.abs(i - 2)) * .07, .17], .05, cream, 4);
    for (const sd of [-1, 1]) {
      /* branching antlers */
      spike(o, [sd * .13, .52, -.02], [sd * .42, .82, -.1], .06, horn);
      spike(o, [sd * .36, .76, -.08], [sd * .44, 1.14, -.02], .042, horn);
      spike(o, [sd * .3, .7, -.06], [sd * .27, .98, .08], .034, horn);
      spike(o, [sd * .4, .9, -.06], [sd * .66, 1.02, -.16], .03, horn);
      blade(o, [sd * .16, .4, 0], [sd * .42, .46, -.14], .07, leaf);
    }
  });
  const headGlow = build(o => { for (const sd of [-1, 1]) gem(o, [sd * .065, .345, .17], .036, .02, .02, sap, 4); gem(o, [0, .47, .17], .03, .05, .025, amber, 4); });
  const upperArm = sd => build(o => {
    loft(o, [[-UA - .02, .08, .08], [-.2, .11, .11], [.04, .13, .13]], 7, bark);
    for (let i = 0; i < 5; i++) blade(o, [sd * .06, .12, (i - 2) * .06], [sd * (.34 - Math.abs(i - 2) * .03), -.14 - (i % 2) * .06, (i - 2) * .17], .1, i % 2 ? moss : leafL);
  });
  const foreArm = build(o => {
    loft(o, [[-.45, .1, .1, 0, clay], [-.36, .13, .13, 0, clay], [-.12, .09, .09, 0, skin], [.03, .085, .085, 0, skin]], 8, skin);
    loft(o, [[-.63, .04, .05], [-.55, .07, .075], [-.45, .06, .065]], 7, skin);
  });
  const thigh = build(o => loft(o, [[-TH, .09, .095], [-.3, .13, .135], [.03, .145, .145]], 8, barkD));
  const shin = build(o => {
    loft(o, [[-SH + .02, .08, .085], [-.34, .11, .12, 0, clay], [-.1, .12, .13, 0, clay], [.02, .09, .1, 0, barkD]], 8, bark);
    loft(o, [[-SH - ANKLE, .11, .19, .07], [-SH - .06, .11, .17, .05], [-SH + .06, .09, .1]], 8, bark);
  });
  const weapon = build(o => {
    loft(o, [[-1.3, .035, .035], [-.7, .06, .06, .05], [-.1, .055, .055, -.04], [.55, .06, .06, .03], [1.2, .08, .08]], 6, bark);
    for (const sd of [-1, 1]) { spike(o, [0, 1.15, 0], [sd * .3, 1.45, 0], .075, bark); spike(o, [sd * .26, 1.4, 0], [sd * .14, 1.86, 0], .055, barkD); }
    blade(o, [0, .5, .05], [.28, .66, .12], .09, leaf); blade(o, [0, -.2, .05], [-.24, -.04, .1], .08, leafL);
  });
  const weaponGlow = build(o => { gem(o, [0, 1.55, 0], .12, .2, .12, amber); gem(o, [0, 1.55, 0], .05, .28, .05, sap, 4); });
  const orb = build(o => { gem(o, [0, 0, 0], .13, .17, .13, sap); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; blade(o, [0, 0, 0], [Math.sin(a) * .36, Math.cos(a * 2) * .14, Math.cos(a) * .36], .08, leafL); } });
  const halo = build(o => { for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; gem(o, [Math.sin(a) * .85, (i % 2) * .26, Math.cos(a) * .85], .05, .08, .05, i % 2 ? amber : sap, 4); } });
  return wear(set, { bark, barkD, moss, leaf, leafL, amber, sap, skin, horn, clay, cream }, {
    kind: 'mage', scale: 1.02, hip: 1.34, crouch: .08, chest: 1.02, shoulder: .43, hipW: .16, pelvis, torso, torsoGlow, head, headGlow,
    upperL: upperArm(1), upperR: upperArm(-1), foreL: foreArm, foreR: foreArm, thigh, shin, weapon, weaponGlow, orb, halo,
    cape: { top: .36, bottom: .56, len: 1.35, z: -.3, cols: 5, strips: [0], outer: [.16, .34, .12], inner: [.28, .2, .1], edge: leafL },
  });
}

/* ---------- animal forms ---------- */
/* a loft lying along +z; rings are [z, rx, ry, height, colour] */
function along(o, rings, n, col) {
  const t = [];
  loft(t, rings.map(r => [r[0], r[1], r[2], -(r[3] || 0), r[4]]), n, col);
  /* rotate positions and normals; leave the colours alone */
  for (let i = 0; i < t.length; i += 9) o.push(t[i], -t[i + 2], t[i + 1], t[i + 3], -t[i + 5], t[i + 4], t[i + 6], t[i + 7], t[i + 8]);
}
const segment = (len, r0, r1, col, foot, footCol) => build(o => {
  loft(o, [[-len - .02, r1, r1 * 1.1], [-len * .5, (r0 + r1) * .52, (r0 + r1) * .56], [.05, r0, r0 * 1.15]], 7, col);
  if (foot) {
    loft(o, [[-len - .15, foot, foot * 1.5, foot * .55, footCol], [-len - .03, foot * .95, foot * 1.25, foot * .35, footCol], [-len + .07, r1, r1, 0, footCol]], 7, footCol);
    for (const x of [-.5, 0, .5]) spike(o, [x * foot, -len - .11, foot * 1.7], [x * foot, -len - .15, foot * 2.4], foot * .18, [.86, .8, .66], 4);
  }
});

function bear(set = {}) {
  let fur = [.3, .2, .14], dark = [.19, .13, .1], muzzle = [.55, .42, .28], moss = [.26, .4, .16], stone = [.5, .48, .42], sap = [.6, 1, .5];
  ({ fur = fur, dark = dark, muzzle = muzzle, moss = moss } = set.beast?.bear || {});
  const body = build(o => {
    along(o, [[-1.05, .25, .3], [-.85, .55, .55], [-.3, .62, .6, -.02], [.25, .7, .72, .1], [.7, .6, .62, .12], [1.0, .34, .36, .05]], 11, fur);
    along(o, [[-.2, .3, .16, .55, moss], [.25, .5, .26, .66, moss], [.65, .3, .16, .62, moss]], 8, moss);
    for (const [x, y, z, h] of [[-.2, .76, .35, .34], [.22, .72, .05, .28], [0, .62, -.35, .22], [.05, .85, .1, .4]]) spike(o, [x, y - .08, z], [x * 1.4, y + h, z - .18], .11, stone);
  });
  const head = build(o => {
    along(o, [[-.2, .34, .34], [.14, .39, .37, .03], [.42, .3, .28, -.02], [.55, .19, .17, -.09, muzzle], [.82, .13, .12, -.12, muzzle]], 9, fur);
    gem(o, [0, -.08, .83], .09, .07, .06, dark);
    for (const sd of [-1, 1]) { spike(o, [sd * .24, .26, .02], [sd * .34, .56, -.04], .13, dark); spike(o, [sd * .1, -.2, .7], [sd * .11, -.34, .74], .035, [.9, .85, .7], 4); }
  });
  const headGlow = build(o => { for (const sd of [-1, 1]) gem(o, [sd * .17, .09, .42], .05, .035, .03, sap, 4); });
  const tail = build(o => along(o, [[-.28, .04, .04], [-.14, .14, .13], [0, .1, .1]], 7, dark));
  return { scale: 1.12, h: 1.12, body, head, headGlow, tail, neck: [0, .18, 1.02], rump: [0, .1, -1.02], tails: 1,
    front: [.46, -.12, .66], back: [.42, -.14, -.66], l1: .52, l2: .52, upF: segment(.52, .27, .17, fur), upB: segment(.52, .3, .17, fur),
    lo: segment(.52, .19, .14, fur, .2, dark), stride: .55, lift: .28, phase: [0, .5, .72, .22], bob: .07, rock: .05, flag: [0, .68, -.25] };
}

function cat(set = {}) {
  let coat = [.3, .17, .3], dark = [.14, .08, .17], belly = [.66, .46, .5], stripe = [1, .52, .14], sap = [.75, 1, .35];
  ({ coat = coat, dark = dark, belly = belly, stripe = stripe } = set.beast?.cat || {});
  const body = build(o => {
    along(o, [[-.92, .14, .16], [-.72, .33, .35], [-.3, .24, .27, -.03], [.2, .3, .36, 0], [.62, .36, .4, .04], [.9, .2, .24, .05]], 9, coat);
    along(o, [[-.4, .14, .08, -.24, belly], [.2, .19, .1, -.29, belly], [.7, .14, .09, -.26, belly]], 7, belly);
    for (let i = 0; i < 4; i++) spike(o, [0, .28, .42 - i * .3], [0, .52 - i * .03, .22 - i * .3], .075, dark, 4);
  });
  const stripes = build(o => { for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) { const z = .46 - i * .3, w = i === 2 ? .25 : .31; spike(o, [sd * (w - .03), .22, z], [sd * (w + .025), -.08, z - .09], .032, stripe, 3); } });
  const head = build(o => {
    along(o, [[-.14, .2, .2], [.06, .27, .24, .02], [.28, .21, .18, -.02], [.46, .11, .1, -.08, belly]], 9, coat);
    gem(o, [0, -.05, .47], .05, .04, .03, dark);
    for (const sd of [-1, 1]) {
      spike(o, [sd * .17, .15, .02], [sd * .34, .56, -.08], .1, dark, 4);
      spike(o, [sd * .2, -.04, .16], [sd * .42, -.14, .02], .07, coat, 4);
      spike(o, [sd * .07, -.13, .4], [sd * .07, -.26, .43], .022, [.95, .9, .8], 3);
    }
  });
  const headGlow = build(o => { for (const sd of [-1, 1]) spike(o, [sd * .07, .05, .29], [sd * .2, .11, .21], .035, sap, 4); });
  const tail = build(o => along(o, [[-.42, .06, .06], [-.2, .085, .085], [.02, .09, .09]], 6, coat));
  return { scale: 1.08, h: 1.02, body, bodyGlow: stripes, head, headGlow, tail, neck: [0, .24, .94], rump: [0, .1, -.86], tails: 4,
    front: [.26, -.1, .62], back: [.26, -.06, -.62], l1: .5, l2: .5, upF: segment(.5, .15, .085, coat), upB: segment(.5, .2, .085, coat),
    lo: segment(.5, .095, .065, dark, .11, dark), stride: .7, lift: .4, phase: [0, .12, .55, .67], bob: .12, rock: .11, flag: [0, .34, -.05] };
}

function travel(set = {}) {
  let coat = [.62, .45, .26], dark = [.3, .2, .13], cream = [.88, .8, .62], teal = [.35, 1, .85], horn = [.8, .72, .55];
  ({ coat = coat, dark = dark, cream = cream, horn = horn } = set.beast?.travel || {});
  const body = build(o => {
    along(o, [[-.86, .16, .18], [-.66, .32, .34, .02], [-.2, .28, .3], [.3, .32, .38, .02], [.66, .28, .34, .06], [.86, .14, .2, .12]], 10, coat);
    along(o, [[-.5, .15, .08, -.24, cream], [.1, .17, .09, -.27, cream], [.66, .14, .1, -.22, cream]], 7, cream);
    spike(o, [0, .06, .66], [0, .74, 1.02], .2, coat, 7);
    for (let i = 0; i < 4; i++) spike(o, [0, .28 + i * .13, .6 + i * .1], [0, .44 + i * .13, .34 + i * .1], .07, dark, 4);
  });
  const head = build(o => {
    along(o, [[-.14, .13, .15], [.06, .17, .17, .01], [.3, .11, .11, -.05], [.5, .07, .07, -.1, dark]], 8, coat);
    for (const sd of [-1, 1]) {
      spike(o, [sd * .12, .1, -.02], [sd * .34, .28, -.16], .07, coat, 4);
      const a = [sd * .08, .14, .02], b = [sd * .34, .56, -.14], c = [sd * .66, .84, -.34], d = [sd * .62, 1.2, -.22];
      spike(o, a, b, .065, horn); spike(o, b, c, .05, horn); spike(o, c, d, .036, horn);
      spike(o, b, [sd * .3, .96, .1], .04, horn); spike(o, c, [sd * .98, .98, -.42], .03, horn);
    }
  });
  const headGlow = build(o => { for (const sd of [-1, 1]) { gem(o, [sd * .14, .05, .14], .03, .03, .035, teal, 4); gem(o, [sd * .62, 1.22, -.22], .04, .07, .04, teal, 4); gem(o, [sd * .98, 1, -.42], .035, .055, .035, teal, 4); } });
  const tail = build(o => along(o, [[-.34, .03, .04], [-.16, .12, .14], [.02, .08, .08]], 6, cream));
  return { scale: 1.06, h: 1.36, body, head, headGlow, tail, neck: [0, .78, 1.0], rump: [0, .14, -.82], tails: 1,
    front: [.22, -.12, .56], back: [.22, -.1, -.6], l1: .68, l2: .68, upF: segment(.68, .14, .07, coat), upB: segment(.68, .19, .07, coat),
    lo: segment(.68, .072, .05, cream, .085, dark), stride: .9, lift: .55, phase: [0, .1, .5, .6], bob: .16, rock: .09, flag: [0, .36, -.1] };
}
const beastMakers = { bear, cat, travel }, beasts = {};
function beastOf(form, armour) {
  const set = setFor('druid', armour), key = set ? form + '|' + armour : form;
  if (beasts[key]) return beasts[key];
  const r = beastMakers[form](set || undefined);
  if (set) r.extra = build(o => set.adorn(o, form, r));
  return (beasts[key] = r);
}

/* ---------- team banners, worn on a pole at the back: our own two designs ---------- */
const banners = {};
function bannerOf(team) {
  if (banners[team]) return banners[team];
  const wood = [.36, .26, .18], metal = [.82, .7, .4];
  /* team 0: sky blue with a white twin-peak under a diamond; team 1: crimson with a gold three-pronged flame */
  const field = team ? [.72, .08, .09] : [.07, .36, .82], trim = team ? [1, .72, .2] : [.86, .95, 1], mark = team ? [1, .8, .25] : [.95, 1, 1];
  const pole = build(o => {
    loft(o, [[-.5, .035, .035], [1.5, .03, .03]], 6, wood);
    loft(o, [[1.36, .026, .026, 0, metal], [1.4, .026, .026, 0, metal]], 6, metal);
    for (const [a, b] of [[[-.34, 1.38, 0], [.34, 1.38, 0]]]) { spike(o, [0, a[1], 0], a, .032, metal, 4); spike(o, [0, b[1], 0], b, .032, metal, 4); }
    if (team) for (const x of [-1, 0, 1]) spike(o, [x * .04, 1.46, 0], [x * .15, 1.74 - Math.abs(x) * .06, 0], .04, metal, 4);
    else gem(o, [0, 1.62, 0], .09, .16, .09, metal, 4);
  });
  /* the cloth hangs down from y = 0, seen from both sides */
  const cloth = build(o => {
    const w = .3, both = (a, b, c, d, col, lift) => { for (const z of [lift, -lift]) quad(o, [a[0], a[1], z], [b[0], b[1], z], [c[0], c[1], z], [d[0], d[1], z], col); };
    both([-w, 0], [w, 0], [w, -.62], [-w, -.62], field, .008);
    if (team) { for (const sd of [-1, 1]) both([0, -.62], [sd * w, -.62], [sd * w, -.9], [sd * w, -.9], field, .008); }
    else both([-w, -.62], [w, -.62], [0, -.88], [0, -.88], field, .008);
    for (const sd of [-1, 1]) both([sd * w, 0], [sd * (w - .055), 0], [sd * (w - .055), -.62], [sd * w, -.62], trim, .014);
    both([-w, 0], [w, 0], [w, -.07], [-w, -.07], trim, .014);
    if (team) {
      for (const [x, h] of [[-.13, -.3], [0, -.14], [.13, -.3]]) both([x - .05, -.46], [x + .05, -.46], [x, h], [x, h], mark, .02);
      both([-.19, -.46], [.19, -.46], [.11, -.56], [-.11, -.56], mark, .02);
    } else {
      both([0, -.11], [.09, -.2], [0, -.29], [-.09, -.2], mark, .02);
      for (const sd of [-1, 1]) both([sd * .2, -.55], [sd * .11, -.33], [0, -.5], [sd * .07, -.56], mark, .02);
    }
  });
  return (banners[team] = { pole, cloth });
}

/* ================= cosmetics: vendor looks, all our own designs. Nothing here changes a number ================= */
const tau = (i, n) => i / n * TAU;
const band = (o, y, rx, rz, h, col, n = 10, cz = 0) => loft(o, [[y, rx, rz, cz], [y + h, rx, rz, cz]], n, col);
const face = (o, c, col) => {
  loft(o, [[0, .1, .1], [.16, .1, .1]], 8, col);
  loft(o, [[.11, .08, .09, .03], [.22, .15, .16, .01], [.38, .17, .17], [.5, .14, .15, -.01], [.56, .07, .09, -.02]], 9, col);
};
const eyes = (o, col, y = .345, z = .175) => { for (const s of [-1, 1]) gem(o, [s * .065, y, z], .038, .022, .022, col, 4); };
/* a broad flat hat brim at height y */
const brim = (o, y, r, col, under, n = 12) => loft(o, [[y - .035, r * .55, r * .55, 0, under], [y, r, r, 0, under], [y + .03, r * .92, r * .92, 0, col], [y + .05, .2, .2, 0, col]], n, col);
/* toadstool: stalk from a to b, spotted cap on top */
function toadstool(o, a, b, r, cap, stalk, spot) {
  spike(o, a, mad(b, sub(b, a), .15), r * .42, stalk, 6);
  loft(o, [[b[1] - r * .28, r, r, b[2]], [b[1] + r * .18, r * .8, r * .8, b[2]], [b[1] + r * .55, r * .22, r * .22, b[2]]], 9, cap, b[0]);
  for (let i = 0; i < 4; i++) gem(o, [b[0] + Math.sin(tau(i, 4) + .6) * r * .6, b[1] + r * .34, b[2] + Math.cos(tau(i, 4) + .6) * r * .6], r * .13, r * .1, r * .13, spot, 4);
}
/* a five-petal flower facing up and slightly out */
function flower(o, p, r, petal, heart) {
  for (let i = 0; i < 5; i++) {
    const a = tau(i, 5), tip = [p[0] + Math.sin(a) * r, p[1] + r * .15, p[2] + Math.cos(a) * r];
    const l = [p[0] + Math.sin(a - .6) * r * .6, p[1] + r * .08, p[2] + Math.cos(a - .6) * r * .6], m = [p[0] + Math.sin(a + .6) * r * .6, p[1] + r * .08, p[2] + Math.cos(a + .6) * r * .6];
    sheet(o, p, l, tip, m, petal, shade(petal, .75));
  }
  gem(o, [p[0], p[1] + r * .14, p[2]], r * .26, r * .2, r * .26, heart, 4);
}

const SETS = {
  /* ---- mage ---- */
  starwright: {
    cls: 'rimecaller',
    pal: { robe: [.36, .1, .42], robe2: [.2, .06, .28], teal: [.78, .56, .16], silver: [.96, .82, .42], ice: [1, .84, .4] },
    head(o, c) {
      face(o, c, c.skin);
      loft(o, [[.11, .1, .12, .045], [.22, .17, .185, .02], [.29, .185, .19, .005]], 10, c.white);
      spike(o, [0, .16, .14], [0, -.16, .2], .09, c.white, 5); // a pointed beard
      brim(o, .46, .52, c.robe, c.robe2);
      loft(o, [[.49, .24, .24], [.72, .17, .17, -.03], [.96, .09, .09, -.1], [1.12, .045, .045, -.2]], 10, c.robe);
      spike(o, [0, 1.1, -.19], [0, 1.04, -.52], .045, c.robe, 5);
      band(o, .5, .25, .25, .07, c.silver);
      gem(o, [0, .6, .24], .06, .09, .04, c.ice, 4);
    },
    torso(o, c) {
      for (let i = 0; i < 7; i++) { // fanned collar
        const a = (i - 3) * .32, base = [Math.sin(a) * .2, 1.06, -.16], tip = [Math.sin(a) * .72, 1.55 - Math.abs(i - 3) * .06, -.34];
        spike(o, base, tip, .08, i % 2 ? c.teal : c.robe, 4);
        gem(o, tip, .035, .055, .035, c.silver, 4);
      }
    },
  },
  glasswright: {
    cls: 'rimecaller',
    pal: { robe: [.78, .86, .9], robe2: [.18, .42, .48], teal: [.2, .74, .72], silver: [.95, .98, 1], ice: [.7, 1, .96], hair: [.3, .7, .74] },
    head(o, c) {
      face(o, c, c.skin);
      loft(o, [[.11, .1, .12, .045], [.22, .17, .185, .02], [.29, .185, .19, .005]], 10, c.robe2);
      loft(o, [[.4, .2, .2, -.05], [.53, .18, .19, -.05], [.6, .09, .1, -.06]], 10, c.hair);
      band(o, .42, .205, .21, .07, c.silver, 12);
      for (let i = 0; i < 7; i++) {
        const a = tau(i, 7), h = i ? (i === 1 || i === 6 ? .34 : .24) : .46;
        spike(o, [Math.sin(a) * .2, .46, Math.cos(a) * .2], [Math.sin(a) * .34, .48 + h, Math.cos(a) * .34], .055, i % 2 ? c.teal : c.ice, 4);
      }
    },
    torso(o, c) {
      for (const s of [-1, 1]) {
        gem(o, [s * .52, 1.22, -.04], .14, .36, .14, c.ice, 5);
        gem(o, [s * .7, 1.06, -.02], .09, .24, .09, c.teal, 5);
        gem(o, [s * .36, 1.3, -.22], .08, .26, .08, c.silver, 5);
      }
    },
  },
  /* ---- warrior ---- */
  anvilborn: {
    cls: 'ironsworn',
    pal: { iron: [.42, .3, .2], dark: [.2, .15, .13], edge: [.86, .66, .34], bronze: [.56, .58, .62], red: [.1, .24, .5] },
    head(o, c) {
      loft(o, [[0, .14, .14], [.14, .14, .14]], 8, c.dark);
      loft(o, [[.05, .24, .25, .02], [.56, .26, .27], [.62, .23, .24]], 8, c.iron);
      band(o, .56, .285, .295, .07, c.edge, 8);
      quad(o, [-.18, .3, .272], [.18, .3, .272], [.18, .37, .272], [-.18, .37, .272], c.dark);
      quad(o, [-.03, .1, .276], [.03, .1, .276], [.03, .3, .276], [-.03, .3, .276], c.dark);
      for (const s of [-1, 1]) { // twin fins
        sheet(o, [s * .2, .6, .18], [s * .34, .98, -.02], [s * .36, .94, -.3], [s * .22, .6, -.2], c.edge, c.bronze);
        spike(o, [s * .27, .3, 0], [s * .42, .34, 0], .07, c.bronze, 4);
      }
    },
    glow(o, c) { eyes(o, c.ember, .335, .278); },
    upper(o, c, s, big) {
      const k = big ? 1.2 : 1, x = s * .12;
      loft(o, [[-.14, .24 * k, .25 * k, 0, c.iron, x], [.14, .28 * k, .29 * k, 0, c.iron, x]], 4, c.iron);
      loft(o, [[.14, .31 * k, .32 * k, 0, c.edge, x], [.2, .31 * k, .32 * k, 0, c.edge, x]], 4, c.edge);
      loft(o, [[.2, .16 * k, .18 * k, 0, c.iron, x], [.34 * k, .12 * k, .14 * k, 0, c.bronze, x]], 4, c.iron);
      for (const z of [-.14, .14]) gem(o, [s * .3 * k, .02, z], .05, .05, .05, c.bronze, 4);
    },
  },
  cindercrown: {
    cls: 'ironsworn',
    pal: { iron: [.14, .13, .15], dark: [.08, .07, .09], edge: [.72, .3, .1], bronze: [.3, .26, .28], red: [.9, .34, .04], ember: [1, .7, .12], fur: [.12, .1, .11] },
    head(o, c) {
      loft(o, [[0, .14, .14], [.14, .14, .14]], 8, c.dark);
      loft(o, [[.07, .15, .18, .05], [.19, .21, .23, .02], [.37, .22, .23], [.5, .2, .21, -.01]], 8, c.iron);
      band(o, .44, .24, .25, .08, c.edge, 9);
      for (let i = 0; i < 9; i++) {
        const a = tau(i, 9), h = i % 2 ? .28 : .46;
        spike(o, [Math.sin(a) * .22, .5, Math.cos(a) * .23], [Math.sin(a) * .34, .5 + h, Math.cos(a) * .35], .06, i % 2 ? c.edge : c.iron, 4);
      }
      spike(o, [0, .2, .2], [0, -.06, .24], .07, c.iron, 4);
    },
    glow(o, c) { eyes(o, c.ember, .33, .235); gem(o, [0, .56, 0], .12, .16, .12, c.ember, 5); },
    upper(o, c, s, big) {
      const k = big ? 1.22 : 1, x = s * .1;
      loft(o, [[-.18, .24 * k, .25 * k, 0, c.iron, x], [.08, .22 * k, .23 * k, 0, c.iron, x], [.16, .12, .13, 0, c.dark, x]], 8, c.iron);
      for (const [z, h] of big ? [[.1, .56], [-.14, .44]] : [[0, .4]]) { // chimneys
        loft(o, [[.08, .09, .09, z, c.bronze, x * 1.6], [h, .075, .075, z, c.bronze, x * 2]], 7, c.bronze);
        loft(o, [[h, .1, .1, z, c.edge, x * 2], [h + .05, .1, .1, z, c.edge, x * 2]], 7, c.edge);
        gem(o, [x * 2, h + .08, z], .06, .09, .06, c.ember, 4);
      }
    },
  },
  /* ---- rogue ---- */
  magpie: {
    cls: 'rogue',
    pal: { hide: [.08, .36, .34], black: [.11, .12, .16], plum: [.9, .9, .86], strap: [.32, .22, .14], brass: [.98, .78, .26] },
    head(o, c) {
      face(o, c, c.skin);
      loft(o, [[.1, .1, .12, .04], [.22, .165, .175, .012], [.3, .17, .175]], 9, c.black);
      brim(o, .46, .44, c.black, c.hide, 9);
      loft(o, [[.49, .2, .2], [.7, .16, .16], [.74, .06, .06]], 9, c.black);
      band(o, .52, .215, .215, .06, c.brass, 9);
      for (const [a, b] of [[[.2, .55, 0], [.46, .92, -.42]], [[.18, .55, .06], [.52, .78, -.34]]]) {
        const m = mad(a, sub(b, a), .5);
        sheet(o, a, [m[0] + .09, m[1] + .06, m[2]], b, [m[0] - .06, m[1] - .03, m[2]], c.plum, c.hide);
      }
    },
    torso(o, c) {
      for (const s of [-1, 1]) {
        sheet(o, [s * .04, .2, -.22], [s * .26, .2, -.18], [s * .48, -.72, -.5], [s * .1, -.5, -.44], c.hide, c.brass);
        spike(o, [s * .28, 1.02, 0], [s * .52, 1.06, -.04], .08, c.brass, 5);
      }
    },
  },
  nightmoth: {
    cls: 'rogue',
    pal: { hide: [.5, .44, .66], black: [.17, .14, .26], plum: [.82, .76, .96], strap: [.34, .28, .46], brass: [.9, .9, 1], venom: [.78, .7, 1] },
    head(o, c) {
      face(o, c, c.skin);
      loft(o, [[.09, .1, .12, .05], [.22, .18, .19, .01], [.3, .185, .19]], 9, c.plum);
      loft(o, [[.36, .2, .21, -.02], [.52, .16, .18, -.04], [.6, .06, .07, -.05]], 10, c.black);
      for (const s of [-1, 1]) { // feathery antennae
        const root = [s * .08, .54, .1], tip = [s * .4, 1.08, .02];
        spike(o, root, tip, .025, c.plum, 4);
        for (let i = 1; i < 5; i++) {
          const p = mad(root, sub(tip, root), i / 5);
          for (const d of [-1, 1]) spike(o, p, [p[0] + s * .1 * d, p[1] + .09 - .04 * d, p[2]], .014, c.brass, 3);
        }
      }
    },
    torso(o, c) {
      for (const s of [-1, 1]) {
        sheet(o, [s * .12, 1.02, -.22], [s * .82, 1.36, -.36], [s * .95, .72, -.44], [s * .34, .52, -.34], c.plum, c.hide);
        sheet(o, [s * .34, .52, -.34], [s * .76, .42, -.48], [s * .52, -.1, -.46], [s * .16, .3, -.3], c.hide, c.black);
        gem(o, [s * .62, 1, -.38], .07, .09, .03, c.venom, 6);
      }
    },
  },
  /* ---- druid: caster and every animal form ---- */
  mirecap: {
    cls: 'druid',
    pal: { bark: [.62, .54, .4], barkD: [.3, .22, .18], moss: [.62, .2, .1], leaf: [.82, .3, .12], leafL: [.96, .62, .2], clay: [.34, .18, .14], amber: [.6, 1, .7] },
    beast: {
      bear: { fur: [.42, .34, .26], dark: [.24, .18, .14], moss: [.66, .24, .12] },
      cat: { coat: [.52, .2, .12], dark: [.2, .1, .08], belly: [.9, .82, .66], stripe: [.98, .9, .7] },
      travel: { coat: [.46, .36, .3], dark: [.22, .16, .14], cream: [.92, .86, .72] },
    },
    head(o, c) {
      face(o, c, c.skin);
      for (let i = 0; i < 5; i++) spike(o, [(i - 2) * .05, .2, .12], [(i - 2) * .09, -.06 - (2 - Math.abs(i - 2)) * .07, .17], .05, c.cream, 4);
      loft(o, [[.45, .5, .5, 0, c.cream], [.55, .46, .46], [.74, .31, .31, -.02], [.86, .1, .1, -.03]], 12, c.leaf);
      for (let i = 0; i < 7; i++) gem(o, [Math.sin(tau(i, 7)) * .33, .7, Math.cos(tau(i, 7)) * .33 - .02], .06, .05, .06, c.cream, 5);
    },
    torso(o, c) { for (const s of [-1, 1]) { toadstool(o, [s * .4, 1, 0], [s * .62, 1.34, -.04], .2, c.leaf, c.cream, c.cream); toadstool(o, [s * .3, 1.02, -.16], [s * .34, 1.38, -.3], .12, c.leafL, c.cream, c.cream); } },
    adorn(o, form, r) {
      const cap = [.82, .3, .12], stalk = [.9, .84, .66], top = { bear: .78, cat: .34, travel: .34 }[form], z = -r.scale * .1;
      for (const [x, dz, h, s] of [[-.2, .3, .24, .2], [.18, -.05, .34, .24], [-.06, -.4, .18, .15]])
        toadstool(o, [x, top - .14, z + dz], [x * 1.5, top + h, z + dz - .08], form === 'bear' ? s : s * .8, cap, stalk, stalk);
    },
  },
  blossom: {
    cls: 'druid',
    pal: { bark: [.4, .26, .22], barkD: [.24, .14, .14], moss: [.86, .42, .6], leaf: [1, .6, .74], leafL: [1, .86, .9], clay: [.3, .46, .24], amber: [1, .88, .4] },
    beast: {
      bear: { fur: [.5, .34, .3], dark: [.3, .2, .18], moss: [.92, .5, .66] },
      cat: { coat: [.86, .76, .78], dark: [.5, .3, .38], belly: [1, .94, .94], stripe: [.98, .42, .62] },
      travel: { coat: [.8, .62, .6], dark: [.44, .28, .3], cream: [1, .92, .9], horn: [.62, .44, .3] },
    },
    head(o, c) {
      face(o, c, c.skin);
      loft(o, [[.34, .185, .2, -.035], [.5, .19, .2, -.04], [.63, .09, .11, -.07]], 9, c.barkD);
      for (const [x, y, z, a] of [[-.14, .3, -.14, .5], [.14, .3, -.14, .5], [0, .34, -.18, .55]]) spike(o, [x, y, z], [x * 2, y - a, z - .2], .08, c.barkD, 4);
      for (let i = 0; i < 8; i++) flower(o, [Math.sin(tau(i, 8)) * .23, .5 + (i % 2) * .03, Math.cos(tau(i, 8)) * .23 - .02], i % 2 ? .1 : .14, i % 2 ? c.leafL : c.leaf, c.amber);
      for (const s of [-1, 1]) { spike(o, [s * .14, .56, -.04], [s * .36, .98, -.1], .035, c.horn, 4); flower(o, [s * .36, .99, -.1], .12, c.leafL, c.amber); }
    },
    torso(o, c) { for (let i = 0; i < 10; i++) { const a = tau(i, 10); flower(o, [Math.sin(a) * .47, 1.06 - (i % 2) * .08, Math.cos(a) * .31], .15, i % 2 ? c.leafL : c.leaf, c.amber); } },
    adorn(o, form, r) {
      const pink = [1, .6, .76], white = [1, .9, .93], gold = [1, .85, .35], top = { bear: .72, cat: .34, travel: .32 }[form];
      for (const [x, z, s] of [[-.16, .34, .2], [.18, .1, .24], [-.1, -.2, .22], [.14, -.46, .17]])
        flower(o, [x, top + .03 - Math.abs(z) * .08, z], form === 'bear' ? s * 1.3 : s, x < 0 ? pink : white, gold);
      const [x, y, z] = r.neck;
      for (let i = 0; i < 9; i++) { const a = tau(i, 9), w = form === 'bear' ? .46 : .26; flower(o, [x + Math.sin(a) * w, y - (form === 'travel' ? .3 : .02) + Math.cos(a) * w * .8, z - .2], .12, i % 2 ? pink : white, gold); }
    },
  },
};
const setFor = (cls, id) => Object.hasOwn(SETS, id) && SETS[id].cls === cls ? SETS[id] : null;

/* swap in an armour set's pieces over a freshly made rig */
function wear(set, c, rig) {
  if (!set) return rig;
  const part = (f, ...args) => build(o => f(o, c, ...args));
  if (set.head) {
    rig.head = part(set.head);
    rig.headGlow = build(o => set.glow ? set.glow(o, c) : eyes(o, c.venom || c.ice || c.sap || c.ember));
  }
  /* the class torso stays; the set's pieces are drawn over it */
  if (set.torso) rig.over = part(set.torso);
  if (set.upper) { rig.upperL = part(set.upper, 1, true); rig.upperR = part(set.upper, -1, false); }
  /* cloth takes the new colours too */
  if (rig.cape) rig.cape = { ...rig.cape, ...capeColours(rig.kind, c) };
  if (rig.skirt) rig.skirt = { out: c.robe, in: c.robe2, trim: c.silver, hem: c.teal };
  if (rig.tabard) rig.tabard = { out: c.red, trim: c.bronze };
  return rig;
}
const capeColours = (kind, c) =>
  c.robe ? { outer: c.robe2, inner: c.robe, edge: c.silver }
    : c.bark ? { outer: c.moss, inner: c.barkD, edge: c.leafL }
      : c.iron ? { outer: c.red, inner: shade(c.red, .55), edge: c.edge }
        : { outer: c.hide, inner: c.black, edge: c.brass };

/* ---- weapon enchants: a recoloured edge and a short looping effect, built once per weapon and colour ---- */
const BEATS = 12;
const ENCHANTS = {
  blood: { main: [.85, .04, .03], hot: [1, .3, .22], fall: -.55, r: .06 },
  frost: { main: [.5, .86, 1], hot: [.95, 1, 1], fall: 0, r: .07 },
  ember: { main: [1, .42, .04], hot: [1, .86, .3], fall: .5, r: .08 },
  shadow: { main: [.5, .14, .85], hot: [.82, .55, 1], fall: .42, r: .075 },
  dawn: { main: [1, .78, .22], hot: [1, .97, .75], fall: 0, r: .05 },
};
/* the striking part of each weapon, as points in weapon space */
const EDGES = {
  rimecaller: [[0, 1.25, 0], [.25, 1.5, 0], [0, 1.68, 0], [-.25, 1.5, 0], [0, 1.9, 0], [0, 1.45, .1]],
  druid: [[0, 1.2, 0], [.26, 1.45, 0], [0, 1.6, 0], [-.26, 1.45, 0], [.14, 1.84, 0], [-.14, 1.84, 0]],
  ironsworn: [[0, .8, .46], [0, 1.02, .62], [0, 1.34, .67], [0, 1.66, .58], [0, 1.88, .36], [0, 2, 0]],
  rogue: [[0, .24, .09], [0, .42, .12], [0, .56, .1], [0, .68, .08], [0, .8, -.02], [0, .92, -.1]],
};
const charms = {};
function enchantOf(rig, id) {
  if (!Object.hasOwn(ENCHANTS, id)) return null;
  const who = rig.who, key = who + '|' + id;
  if (charms[key]) return charms[key];
  const e = ENCHANTS[id], edge = EDGES[who], size = who === 'rogue' ? .6 : 1;
  const glow = build(o => {
    for (let i = 0; i + 1 < edge.length; i++) spike(o, edge[i], mad(edge[i], sub(edge[i + 1], edge[i]), 1.1), .05 * size, i % 2 ? e.main : e.hot, 4);
    if (who === 'rimecaller' || who === 'druid') gem(o, [0, 1.62, 0], .14, .28, .14, e.main);
  });
  const frames = Array.from({ length: BEATS }, (_, f) => build(o => {
    edge.forEach((p, i) => {
      for (let n = 0; n < 2; n++) {
        const k = (f / BEATS + i * .37 + n * .5) % 1, fade = Math.sin(k * Math.PI), a = i * 2.4 + n * 3 + k * 4;
        const r = e.r * size * (.25 + fade);
        /* drift is along the weapon: blood runs back to the hand, fire and shadow climb */
        const at = [p[0] + Math.sin(a) * .09 * size, p[1] + e.fall * k * size, p[2] + Math.cos(a) * .09 * size];
        if (id === 'frost') spike(o, p, mad(p, [Math.sin(a), Math.cos(a * 1.7), Math.cos(a)], .24 * size * fade + .02), r * .5, n ? e.hot : e.main, 3);
        else if (id === 'blood') { gem(o, at, r * .6, r * 1.5, r * .6, e.main, 4); }
        else if (id !== 'dawn') spike(o, at, [at[0], at[1] + r * 4, at[2]], r, n ? e.hot : e.main, 4);
        else gem(o, at, r * .7, r * .7, r * .7, e.hot, 4);
      }
    });
    if (id === 'dawn') {
      const y = edge[2][1], cz = who === 'ironsworn' ? .3 : 0;
      for (let i = 0; i < 6; i++) { const a = tau(i, 6) + tau(f, BEATS * 6); gem(o, [Math.sin(a) * .42 * size, y, cz + Math.cos(a) * .42 * size], .05 * size, .11 * size, .05 * size, i % 2 ? e.hot : e.main, 4); }
    }
  }));
  return (charms[key] = { glow, frames });
}
/* the same enchant on an animal's claws */
const clawSets = {};
function clawsOf(id) {
  if (!Object.hasOwn(ENCHANTS, id)) return null;
  const e = ENCHANTS[id];
  return clawSets[id] || (clawSets[id] = Array.from({ length: BEATS }, (_, f) => build(o => {
    for (const x of [-1, 0, 1]) spike(o, [x * .07, -.04, .14], [x * .1, -.08, .34], .035, e.hot, 4);
    for (let n = 0; n < 4; n++) { const k = (f / BEATS + n * .25) % 1, a = n * 1.9 + k * 3; gem(o, [Math.sin(a) * .17, e.fall < 0 ? .1 - k * .2 : k * .5, .08 + Math.cos(a) * .17], .035 * (1.2 - k), .075 * (1.2 - k), .035 * (1.2 - k), n % 2 ? e.hot : e.main, 4); }
  })));
}

/* ---- auras: a few motes at the feet. Deliberately small and sparse, so they never read as a spell ---- */
const AURAS = {
  'aura-embers': { col: [[1, .5, .08], [1, .8, .3]], n: 10, rise: .9, draw: (o, p, r, c) => spike(o, p, [p[0], p[1] + r * 3.5, p[2]], r, c, 4) },
  'aura-snow': { col: [[.95, .98, 1], [.7, .88, 1]], n: 12, rise: -.8, draw: (o, p, r, c) => { gem(o, p, r * 1.6, r * .35, r * .35, c, 4); gem(o, p, r * .35, r * .35, r * 1.6, c, 4); gem(o, p, r * .35, r * 1.6, r * .35, c, 4); } },
  'aura-moths': { col: [[.9, 1, .7], [.75, .9, .5]], n: 5, rise: .25, draw: (o, p, r, c) => { for (const s of [-1, 1]) sheet(o, p, [p[0] + s * r * 3, p[1] + r * 2.4, p[2]], [p[0] + s * r * 3.6, p[1] + r * .4, p[2]], [p[0] + s * r, p[1] - r, p[2]], c, c); gem(o, p, r * .5, r * 1.2, r * .5, [1, .8, .3], 4); } },
};
const auraSets = {};
function auraOf(id) {
  if (!Object.hasOwn(AURAS, id)) return null;
  const a = AURAS[id];
  return auraSets[id] || (auraSets[id] = Array.from({ length: BEATS }, (_, f) => build(o => {
    for (let i = 0; i < a.n; i++) {
      const k = ((f / BEATS * Math.sign(a.rise) + i * .618) % 1 + 1) % 1, ang = tau(i, a.n), rad = .72 + (i % 3) * .12;
      const y = a.rise > 0 ? .1 + k * a.rise : .15 + (1 - k) * -a.rise;
      a.draw(o, [Math.sin(ang) * rad, y, Math.cos(ang) * rad], .028 * (.35 + Math.sin(k * Math.PI)), a.col[i % 2]);
    }
  })));
}
function drawAura(put, id, t, alive) {
  const frames = auraOf(id);
  if (frames && alive > .5) put(frames[Math.floor(t * 8) % BEATS], frame([0, 0, 0], t * .55), 1);
}


/* ================= per-unit animation memory ================= */
const states = new Map();
function stateFor(cls, pose) {
  const key = cls + (pose.id ?? 0);
  let s = states.get(key);
  if (!s) states.set(key, s = { t: pose.t - 1 / 60, move: 0, fwd: 1, side: 0, cast: 0, castAge: 0, air: 0, land: 0, atk: 9, variant: 'none', count: 0, spell: pose.spell, swing: 0, casting: false, dead: 0, cape: .15, capeV: 0, sneak: 0, alpha: 1, cloth: [], clothT: -1, roll: null, dashAge: 0, dash: 0, dashYaw: 0 });
  /* the same unit drawn again this frame (stealth passes): reuse its pose untouched */
  if (s.t === pose.t) { s.again = true; return s; }
  const dt = clamp(pose.t - s.t, 0, .05);
  if (Math.abs(pose.t - s.t) > .5) { s.atk = 9; s.cast = 0; s.air = 0; s.dead = 0; s.land = 0; s.dash = 0; s.clothT = -1; }
  s.t = pose.t; s.dt = dt; s.again = false;
  return s;
}

/* dash lean: snaps in over 40ms, restarts on every new dash, lets go quickly */
function dashStep(s, pose) {
  const r = pose.roll;
  if (r) {
    if (r !== s.roll) { s.dashAge = 0; s.dashYaw = Math.atan2(r.dx, r.dz); }
    s.dashAge += s.dt;
    s.dash = clamp((s.dashAge + .012) / .04);
  } else s.dash = Math.max(0, s.dash - s.dt / .1);
  s.roll = r || null;
}

/* a * b into o, so drawing allocates nothing */
function mulInto(o, a, b) {
  for (let c = 0; c < 16; c += 4) {
    const x = b[c], y = b[c + 1], z = b[c + 2], w = b[c + 3];
    o[c] = a[0] * x + a[4] * y + a[8] * z + a[12] * w; o[c + 1] = a[1] * x + a[5] * y + a[9] * z + a[13] * w;
    o[c + 2] = a[2] * x + a[6] * y + a[10] * z + a[14] * w; o[c + 3] = a[3] * x + a[7] * y + a[11] * z + a[15] * w;
  }
  return o;
}
const scratch = new Float32Array(16);
/* model-to-world: yaw and size, tipped towards the dash and optionally rolled onto one side */
function rootFor(s, x, y, z, yaw, S, flop = 0) {
  const d = s.dash, lean = frame([x, y, z], s.dashYaw, .18 * d);
  const turned = mul(lean, frame([0, 0, 0], yaw - s.dashYaw, 0, flop));
  return mul(turned, model(0, 0, 0, 0, S * (1 + .06 * d), S * (1 - .14 * d), S * (1 + .06 * d)));
}

function drawBanner(put, team, mount, yaw, t, move, fall) {
  const b = bannerOf(team), at = frame(mount, yaw, -.16 - fall * 1.3, .05 * Math.sin(t * 2.3));
  put(b.pole, at);
  put(b.cloth, mulInto(new Float32Array(16), at, frame([0, 1.37, -.045], Math.sin(t * 3.1) * .18, .1 + move * .65 + Math.sin(t * (4 + move * 7)) * (.05 + move * .1))), .25);
}

/* which gesture an ability uses; null = no gesture */
function gesture(s, kind, key, fresh) {
  if (kind === 'mage') {
    if (key === 'flicker') return null;
    return ['glacialRing', 'arcaneBurst', 'frostAegis', 'glacierTomb'].includes(key) ? 'nova' : key === 'winterBreath' ? 'sweep' : 'bolt';
  }
  /* melee classes also swing on their own, so only a newly pressed ability picks a special move */
  if (kind === 'warrior') {
    if (fresh) {
      const v = { cycloneCleave: 'spin', thunderStomp: 'slam', dreadRoar: 'roar', redMist: 'roar', headsman: 'slam', gagStrike: 'punch', mirrorGuard: 'guard', rush: null, harrierLeap: null, trinket: null }[key];
      if (v !== undefined) return v;
    }
    return ['chop', 'slash', 'rise'][s.count++ % 3];
  }
  if (fresh) {
    const v = { eviscerate: 'cross', rupture: 'cross', ambush: 'plunge', garrote: 'plunge', cheapShot: 'pommel', kidneyShot: 'pommel', gouge: 'pommel', sap: 'pommel', kick: 'kick', deadlyThrow: 'throw', blind: 'throw', sliceAndDice: 'flourish', evasion: 'flourish', cloakOfShadows: 'flourish', preparation: 'flourish', stealth: null, vanish: null, sprint: null, shadowstep: null, trinket: null }[key];
    if (v !== undefined) return v;
  }
  return s.count++ % 2 ? 'stabL' : 'stabR';
}

function update(s, r, pose) {
  const dt = s.dt, moving = clamp(pose.speed || 0);
  s.move = approach(s.move, moving, 14, dt);
  const f = pose.fwd ?? 1, side = pose.side ?? 0, mag = Math.hypot(f, side);
  if (mag > .15) { s.fwd = approach(s.fwd, f / mag, 10, dt); s.side = approach(s.side, side / mag, 10, dt); }
  const casting = !!pose.cast;
  if (casting && !s.casting) s.castAge = 0;
  if (casting) s.castAge += dt;
  s.cast = approach(s.cast, casting ? 1 : 0, casting ? 9 : 12, dt);
  if (s.air > .5 && !pose.air) s.land = .28;
  s.air = approach(s.air, pose.air ? 1 : 0, 13, dt);
  s.land = Math.max(0, s.land - dt);
  s.sneak = approach(s.sneak, s.alpha < .99 ? 1 : 0, 6, dt);
  s.atk += dt;
  const swung = (pose.swing || 0) > s.swing + .25, fresh = pose.spell !== s.spell && pose.spell !== undefined;
  const released = r.kind === 'mage' && s.casting && !casting && !pose.dead;
  if (swung || fresh || (released && s.atk > .2)) {
    const v = gesture(s, r.kind, pose.spell, fresh);
    if (v) { s.variant = v; s.atk = 0; }
  }
  s.swing = pose.swing || 0; s.spell = pose.spell; s.casting = casting;
  s.dead = pose.dead > 0 ? s.dead + dt : 0;
  /* cape: damped spring towards a billow angle */
  const want = .08 + s.move * (.2 + .55 * Math.max(0, s.fwd)) + s.air * .5 + (s.variant === 'spin' && s.atk < .6 ? 1.1 : 0);
  s.capeV += ((want - s.cape) * 60 - s.capeV * 8) * dt;
  s.cape = clamp(s.cape + s.capeV * dt, -.05, 1.5);
}

/* ================= attack keyframes, in chest space (right hand is -x) =================
   [time, grip, blade direction, edge direction, chest yaw, chest pitch, off-hand, off-hand blade] */
const E = [0, 0, 1];
const ATTACKS = {
  chop: { len: .72, two: 1, keys: [[.13, [-.28, 1.42, .05], [-.2, .55, -.8], [0, .8, .55], -.5, -.3], [.21, [-.12, .72, .72], [0, -.05, 1], [0, -1, -.05], .1, .34], [.32, [-.05, .2, .62], [.1, -.75, .65], [0, -.65, -.75], .25, .62], [.46, [-.08, .22, .6], [.12, -.72, .66], [0, -.65, -.7], .2, .56]] },
  slash: { len: .72, two: 1, keys: [[.13, [-.62, .85, .05], [-.75, .25, -.6], [-.6, 0, .8], -.95, -.08], [.21, [-.15, .7, .75], [-.1, .02, 1], [1, 0, .1], .05, .2], [.31, [.38, .66, .45], [.95, -.05, -.05], [0, 0, -1], .95, .24], [.46, [.36, .62, .4], [.8, -.1, -.5], [-.3, 0, -1], .9, .2]] },
  rise: { len: .72, two: 1, keys: [[.13, [.3, .34, .3], [.6, -.6, -.5], [-.5, -.2, .8], .8, .3], [.21, [-.1, .72, .76], [-.1, .1, 1], [-.6, .8, 0], -.05, .06], [.31, [-.52, 1.2, .34], [-.6, .75, -.1], [-.7, -.6, -.2], -.8, -.2], [.46, [-.5, 1.22, .26], [-.45, .8, -.35], [-.7, -.6, -.3], -.75, -.18]] },
  slam: { len: .8, two: 1, keys: [[.18, [-.1, 1.6, .1], [0, .9, -.4], [0, .4, .9], 0, -.35], [.28, [-.08, .2, .66], [0, -.85, .5], [0, -.5, -.85], 0, .7], [.55, [-.08, .2, .66], [0, -.85, .5], [0, -.5, -.85], 0, .66]] },
  spin: { len: .68, two: 1, keys: [[.1, [-.55, .75, .25], [-.9, .05, -.4], [-.4, 0, .9], -.5, .1], [.18, [-.45, .72, .55], [-.75, 0, .66], [.66, 0, .75], -.3, .15], [.52, [-.45, .72, .55], [-.75, 0, .66], [.66, 0, .75], .2, .15]] },
  punch: { len: .46, two: 0, keys: [[.08, [-.5, .5, -.1], [-.3, .4, -.85], [0, .8, .55], .55, -.05, [.55, .8, -.2]], [.15, [-.62, .55, -.15], [-.3, .4, -.85], [0, .8, .55], -.65, .24, [.12, .9, .95]], [.26, [-.62, .55, -.15], [-.3, .4, -.85], [0, .8, .55], -.6, .2, [.12, .9, .95]]] },
  roar: { len: .9, two: 0, keys: [[.18, [-.85, .5, .1], [-.5, .5, -.7], [0, .8, .55], 0, -.22, [.95, .72, .15]], [.66, [-.95, .7, .15], [-.6, .7, -.4], [0, .8, .55], 0, -.36, [.95, .8, .2]]] },
  guard: { len: .6, two: 1, keys: [[.1, [-.4, .72, .6], [.95, .3, .05], E, .1, .08], [.42, [-.4, .72, .6], [.95, .3, .05], E, .1, .08]] },
  /* mage */
  bolt: { len: .58, keys: [[.07, [-.55, .7, -.05], [-.1, 1, -.15], E, -.45, -.12, [.5, .7, -.1]], [.16, [-.4, .75, .66], [0, .65, .76], E, .25, .24, [.16, .84, .98]], [.3, [-.42, .72, .62], [0, .7, .72], E, .22, .2, [.18, .82, .95]]] },
  nova: { len: .7, keys: [[.14, [-.35, 1.35, .25], [0, 1, -.1], E, -.1, -.3, [.55, 1.45, .2]], [.25, [-.3, .25, .6], [0, 1, .12], E, .05, .55, [.62, .4, .55]], [.46, [-.3, .25, .6], [0, 1, .12], E, .05, .5, [.62, .4, .55]]] },
  sweep: { len: .7, keys: [[.1, [-.7, .6, .2], [-.6, .6, .5], E, -.7, .05, [.5, .6, .6]], [.26, [-.3, .65, .72], [.1, .5, .86], E, .1, .2, [.15, .68, .85]], [.44, [.1, .65, .55], [.7, .5, .5], E, .7, .18, [-.1, .7, .9]]] },
  /* rogue */
  stabR: { len: .34, keys: [[.06, [-.6, .6, -.15], [.1, .15, 1], [0, -1, 0], -.55, .15, [.4, .55, .5], [-.2, .2, 1]], [.11, [-.2, .72, 1.0], [.1, 0, 1], [0, -1, 0], .55, .34, [.5, .45, .05], [-.1, .1, 1]], [.18, [-.2, .72, .95], [.1, 0, 1], [0, -1, 0], .5, .3, [.5, .45, .1], [-.1, .2, 1]]] },
  stabL: { len: .34, keys: [[.06, [-.4, .55, .5], [.2, .2, 1], [0, -1, 0], .55, .15, [.6, .6, -.15], [-.1, .15, 1]], [.11, [-.5, .45, .05], [.1, .1, 1], [0, -1, 0], -.55, .34, [.2, .72, 1.0], [-.1, 0, 1]], [.18, [-.5, .45, .1], [.1, .2, 1], [0, -1, 0], -.5, .3, [.2, .72, .95], [-.1, 0, 1]]] },
  cross: { len: .56, keys: [[.14, [-.75, 1.15, .1], [-.5, .8, -.3], E, 0, -.2, [.75, 1.15, .1], [.5, .8, -.3]], [.22, [.28, .42, .72], [.8, -.3, .5], E, 0, .5, [-.28, .48, .7], [-.8, -.3, .5]], [.34, [.34, .38, .66], [.8, -.45, .4], E, 0, .48, [-.34, .44, .64], [-.8, -.45, .4]]] },
  plunge: { len: .6, keys: [[.16, [-.35, 1.5, .15], [0, -.3, 1], [0, 1, .3], -.15, -.32, [.35, 1.5, .15], [0, -.3, 1]], [.25, [-.2, .5, .8], [0, -.8, .6], [0, .6, .8], 0, .65, [.2, .5, .8], [0, -.8, .6]], [.4, [-.2, .48, .78], [0, -.8, .6], [0, .6, .8], 0, .62, [.2, .48, .78], [0, -.8, .6]]] },
  pommel: { len: .46, keys: [[.1, [-.55, .8, -.05], [-.2, -.2, -1], [0, 1, 0], -.7, 0, [.45, .7, .35], [0, .3, 1]], [.16, [-.08, .82, .9], [-.3, -.1, -1], [0, 1, 0], .65, .28, [.5, .45, 0], [0, .3, 1]], [.27, [-.08, .82, .85], [-.3, -.1, -1], [0, 1, 0], .6, .26, [.5, .45, 0], [0, .3, 1]]] },
  kick: { len: .5, keys: [[.1, [-.7, .55, .1], [-.3, -.3, -.9], E, -.2, -.1, [.7, .55, .1], [.3, -.3, -.9]], [.18, [-.8, .45, -.2], [-.3, -.3, -.9], E, -.4, -.34, [.6, .75, .35], [.3, .3, .9]], [.28, [-.8, .45, -.2], [-.3, -.3, -.9], E, -.35, -.3, [.6, .72, .35], [.3, .3, .9]]] },
  throw: { len: .55, keys: [[.14, [-.55, 1.35, -.3], [0, .5, -.85], E, -.75, -.18, [.3, .8, .7], [0, .2, 1]], [.21, [-.2, .85, .95], [0, -.1, 1], [0, -1, 0], .6, .3, [.55, .5, -.1], [0, .2, 1]], [.32, [.05, .45, .75], [.3, -.6, .7], [0, -.6, -.6], .7, .4, [.55, .5, -.1], [0, .2, 1]]] },
  flourish: { len: .6, keys: [[.15, [-.3, .8, .55], [.7, .7, 0], E, 0, -.05, [.3, .8, .55], [-.7, .7, 0]], [.4, [-.62, .75, .35], [-.6, .8, 0], E, 0, -.12, [.62, .75, .35], [.6, .8, 0]]] },
};

/* interpolate an attack between the resting pose and its keys */
function sample(A, age, rest) {
  const K = A.keys;
  let i = 0;
  while (i < K.length && age >= K[i][0]) i++;
  let p, q, k;
  if (i === 0) { p = rest; q = K[0]; k = smooth(age / q[0]); }
  else if (i < K.length) { p = K[i - 1]; q = K[i]; k = (age - p[0]) / (q[0] - p[0]); k = i === 1 ? k * k : 1 - (1 - k) * (1 - k); }
  else { p = K[K.length - 1]; q = rest; k = smooth((age - p[0]) / (A.len - p[0])); }
  const w = i === 0 ? k : i >= K.length ? 1 - k : 1;
  const out = [age];
  for (const j of [1, 2, 3, 6, 7]) out[j] = mix(p[j] || rest[j], q[j] || rest[j], k);
  for (const j of [4, 5]) out[j] = lerp(p[j], q[j], k);
  return { key: out, w };
}

/* ================= drawing ================= */
const identity = model(0, 0, 0);

export function drawCharacter(cls, x, y, z, yaw, pose, alpha = 1) {
  if (pose.form && beastMakers[pose.form]) return drawBeast(cls, x, y, z, yaw, pose, alpha);
  const skin = pose.skin, r = rigOf(cls, skin?.armour);
  const s = stateFor(cls, pose);
  if (!s.again) { update(s, r, pose); dashStep(s, pose); }
  s.alpha = alpha;
  const t = pose.t, S = r.scale, mage = r.kind === 'mage', war = r.kind === 'warrior', thief = r.kind === 'rogue';
  const die = s.dead, dk = smooth(die / .34), fall = die ? Math.min(1, Math.pow(Math.max(0, die - .2) / .55, 2)) : 0;
  const bounce = die > .75 ? Math.sin((die - .75) * 14) * .09 * Math.exp(-(die - .75) * 7) : 0;
  const alive = 1 - dk;
  const move = s.move * alive * (1 - s.air), idle = (1 - move) * alive;
  const breathe = Math.sin(t * 2.1) * idle, ph = (pose.walk || 0) * (thief ? 1.3 : war ? 1.1 : 1.2);
  const fw = s.fwd, sd = s.side, back = clamp(-fw), strafe = Math.abs(sd), sneak = thief ? s.sneak : 0;
  const A = ATTACKS[s.variant];
  const attacking = !!A && s.atk < A.len && !die;

  /* ---- hips: turn towards the direction of travel while the chest stays on target ---- */
  const heading = Math.atan2(-sd, Math.abs(fw) + .25) * (fw < -.2 ? -1 : 1);
  const hipYaw = clamp(heading, -.75, .75) * move + (mage ? .2 : thief ? -.42 : -.3) * idle;
  const bob = -Math.cos(ph * 2) * (.085 - back * .045) * move * (thief ? .7 : 1);
  const landDip = Math.sin(clamp(s.land / .28) * Math.PI) * .2;
  const sway = Math.sin(t * .9) * .03 * idle;
  let hipY = r.hip - r.crouch * (1 - (thief ? .3 : .7) * move) + bob - move * .03 - landDip - sneak * .14 + breathe * .012 - s.cast * .07 + s.air * .05;
  hipY = lerp(hipY, .3, dk) - s.dash * .08;
  const lean = (thief ? .5 : .2) * Math.max(0, fw) * move - .16 * back * move + (war ? .06 : thief ? .24 : 0) * idle + landDip * .6 + s.air * .1 + sneak * .2;
  const roll = -sd * .13 * move + Math.sin(ph) * .045 * move + sway * .5;
  const twist = Math.sin(ph) * .2 * move * Math.max(.3, fw);
  let cyaw = -hipYaw * .85 - twist * 2 + (war ? .18 : thief ? .12 : -.05) * idle, cpitch = lean * .7 + breathe * .025 + (war ? .06 : 0);
  const croll = -roll * .7;

  /* ---- resting / running hands (chest space) ---- */
  const swingL = Math.sin(ph);
  let rest;
  if (mage) {
    rest = [0, mix([-.64, .4 + breathe * .02, .2], [-.66, .42 + Math.cos(ph * 2) * .05, .18 - swingL * .34], move),
      mix([-.04, 1, .08], [-.08, .9, .45], move), E, cyaw, cpitch,
      mix([.6, .1 + breathe * .03, .12], [.66, .28 + Math.abs(swingL) * .12, .04 + swingL * .44 * (fw < 0 ? -.6 : 1)], move), E];
  } else if (thief) {
    /* blades up and ready when still; reversed and trailing behind at a sprint */
    const run = move * clamp(fw * 2);
    rest = [0, mix(mix([-.45, .45 + breathe * .02, .48], [-.55, .4, .15 - swingL * .4], move), [-.72, .38, -.28 - swingL * .2], run),
      mix(mix([.15, .35, .92], [.1, .2, 1], move), [-.25, -.12, -.96], run), [0, -1, .2], cyaw, cpitch,
      mix(mix([.5, .5 + breathe * .02, .3], [.55, .4, .15 + swingL * .4], move), [.72, .38, -.28 + swingL * .2], run),
      mix(mix([-.2, -.45, .87], [-.1, .2, 1], move), [.25, -.12, -.96], run)];
  } else {
    /* heavy guard at rest, axe trailing low on the run */
    let grip = mix([-.56, .46 + breathe * .025, .42], [-.7, .26 + Math.cos(ph * 2) * .06, .08 - swingL * .24], move);
    let blade = mix([-.2, .62, -.76], [-.22, -.3, -.93], move), edge = mix([0, .75, .65], [0, -1, .3], move);
    let two = 0;
    if (back > .3 || strafe > .7) { const k = clamp(Math.max(back, strafe * .6)) * move; grip = mix(grip, [-.34, .46, .5], k); blade = mix(blade, [.35, .85, .35], k); edge = mix(edge, [0, -.3, 1], k); two = lerp(two, 1, k); }
    rest = [0, grip, blade, edge, cyaw, cpitch, mix([.74, .12 + breathe * .02, .12], [.72, .46 + Math.max(0, swingL) * .2, .08 + swingL * .55], move), E];
    rest.two = two;
  }

  let [, grip, blade, edge, , , off, offBlade] = rest;
  let two = rest.two || 0, offFixed = !war, spin = 0;
  if (attacking) {
    const { key, w } = sample(A, s.atk, rest);
    grip = key[1]; blade = key[2]; edge = key[3]; cyaw = key[4]; cpitch = key[5];
    if (war) { two = lerp(two, A.two, w); if (A.keys[0][6]) { off = key[6]; offFixed = true; } }
    else { off = key[6]; offBlade = key[7]; }
    if (s.variant === 'spin') spin = -smooth((s.atk - .08) / .46) * TAU;
    if (s.variant === 'slam' && s.atk > .26) hipY -= .16 * (1 - clamp((s.atk - .55) / .25));
    if (s.variant === 'plunge') hipY += s.atk < .25 ? Math.sin(clamp(s.atk / .25) * Math.PI) * .22 : -.14 * (1 - clamp((s.atk - .4) / .2));
    if (s.variant === 'cross' && s.atk > .18) hipY -= .1 * (1 - clamp((s.atk - .36) / .2));
  }

  /* casting: gather power between the hands, growing with time */
  const power = smooth(s.castAge / 1.3);
  if (mage && s.cast > .01) {
    const c = s.cast, tremble = Math.sin(t * 31) * .012 * power;
    grip = mix(grip, [-.62, .7 + power * .5 + tremble, .3], c);
    blade = mix(blade, [.25, .95, .2 - power * .3], c);
    off = mix(off, [.18, .7 + power * .22 + Math.sin(t * 9) * .02, .9], c);
    cyaw = lerp(cyaw, -.22, c); cpitch = lerp(cpitch, .12 - power * .34, c);
  }

  const pelvisPos = [sway + Math.sin(ph) * .045 * move, hipY, -dk * .1 - s.cast * .03];
  const pelvisM = frame(pelvisPos, hipYaw + twist, lean * .5 - fall * 1.5, roll);
  const chestYaw = hipYaw + twist + cyaw;
  const chestM = frame(pelvisPos, chestYaw, cpitch - fall * 1.5, croll);
  const chestAt = p => apply(chestM, p);

  const root = rootFor(s, x, y + bounce * .6, z, yaw + spin, S);
  const put = (me, local, glow = 0) => draw(me, mulInto(scratch, root, local), glow, alpha);

  put(r.pelvis, pelvisM);
  put(r.torso, chestM);
  if (r.over) put(r.over, chestM);
  put(r.torsoGlow, chestM, 1);
  const headM = frame(chestAt([0, r.chest, .01]), hipYaw + twist + cyaw * .45 + Math.sin(t * .7) * .12 * idle * (1 - s.cast), cpitch * (thief ? -.05 : .25) - fall * 1.2 + dk * .35 - breathe * .02, croll * .4 + dk * .25);
  put(r.head, headM);
  put(r.headGlow, headM, 1);

  /* ---- legs ---- */
  const legs = [];
  for (const side of [1, -1]) {
    /* stance for the first part of the cycle (foot travels straight back), then a lifted recovery arc */
    const u = (((ph + (side > 0 ? 0 : Math.PI)) / TAU) % 1 + 1) % 1, stance = .42;
    let along, lift;
    if (u < stance) { along = 1 - 2 * u / stance; lift = 0; }
    else { const k = (u - stance) / (1 - stance); along = -Math.cos(k * Math.PI); lift = Math.sin(k * Math.PI); }
    const stride = (.62 - back * .22 - strafe * .2) * move, high = (.42 - back * .27 - strafe * .2) * move;
    /* local +x is the character's left, so rightward travel is -x */
    const stanceZ = (mage ? side * -.08 : side * (thief ? .32 : .24)) * idle;
    const width = r.hipW + (mage ? .04 : .12) * idle + strafe * .12 * move + .02;
    let foot = [side * width - sd * along * stride * .8, ANKLE + lift * high, stanceZ + fw * along * stride - (fw > 0 ? lift * .12 * move : 0)];
    if (strafe > .3 && lift > 0) foot[2] += side * lift * .12 * strafe * move;
    if (s.air > .01) foot = mix(foot, side > 0 ? [.24, hipY - .72, .3] : [-.24, hipY - 1.05, -.28], s.air);
    if (attacking && move < .5) {
      const w = Math.sin(clamp(s.atk / A.len) * Math.PI) * (1 - move);
      if (s.variant === 'kick') { if (side < 0) foot = mix(foot, [-.1, 1.15, 1.2], s.atk < .18 ? smooth(s.atk / .18) : 1 - smooth((s.atk - .28) / .22)); }
      else foot[2] += (side > 0 ? .26 : -.14) * w;
    }
    if (die) foot = mix(foot, [side * .42, ANKLE - .02, side > 0 ? .5 : .12], dk);
    const hip = apply(pelvisM, [side * r.hipW, -.06, 0]);
    const [knee, end] = ik(hip, foot, TH, SH, [side * .14 + Math.sin(hipYaw), dk * .8, Math.cos(hipYaw)]);
    put(r.thigh, limb(hip, knee, [0, 0, 1]));
    const sm = limb(knee, end, [Math.sin(hipYaw * .7) + side * .06, 0, Math.cos(hipYaw * .7)]);
    put(r.shin, die ? sm : mul(sm, frame([0, 0, 0], 0, clamp((foot[1] - ANKLE) * .35, 0, .2), 0)));
    legs.push({ hip, knee, end });
  }

  /* ---- arms and weapons (solved in chest space) ---- */
  blade = norm(blade);
  const sy = r.chest - .12 + breathe * .014;
  const shoulderR = [-r.shoulder, sy, 0], shoulderL = [r.shoulder, sy, 0];
  let targetR = grip;
  if (die) targetR = mix(targetR, [-1.0, .45, -.05], dk);
  const [elbowR, handR] = ik(shoulderR, targetR, UA, FA + .06, [-.9, -.5, -.6]);
  let targetL = off;
  /* two-handed: the free hand reaches along the haft */
  if (!offFixed) targetL = mix(off, mad(handR, blade, -.36), two);
  if (s.air > .01) targetL = mix(targetL, [.85, .62, .1], s.air);
  if (die) targetL = mix(targetL, [1.0, .5, -.1], dk);
  const [elbowL, handL] = ik(shoulderL, targetL, UA, FA + .06, [.9, -.5, -.6]);
  for (const [sh, elbow, hand, up, fore] of [[shoulderR, elbowR, handR, r.upperR, r.foreR], [shoulderL, elbowL, handL, r.upperL, r.foreL]]) {
    put(up, mul(chestM, limb(sh, elbow, [0, 0, 1])));
    put(fore, mul(chestM, limb(elbow, hand, [0, 0, 1])));
  }
  const charm = enchantOf(r, skin?.enchant), beat = Math.floor(t * 10) % BEATS;
  const hold = (hand, dir, edgeDir, side) => {
    let m = mul(chestM, aim(hand, dir, edgeDir));
    if (die) {
      /* weapons slip from the hands and land flat beside the body */
      const k = smooth((die - .15) / .45);
      m = aim(mix(apply(m, [0, 0, 0]), [side * 1.05, .09, .1], k), mix([m[4], m[5], m[6]], [side * .25, 0, mage ? -1 : 1], k), mix([m[8], m[9], m[10]], [1, 0, 0], k));
    }
    put(r.weapon, m);
    if (charm) { put(charm.glow, m, 1); put(charm.frames[beat], m, 1); }
    else put(r.weaponGlow, m, 1);
  };
  hold(handR, blade, edge, -1);
  if (thief) hold(handL, norm(offBlade), [0, -1, .2], 1);

  if (mage) {
    if (s.cast > .03) {
      const o = chestAt([.1, .92 + power * .22, 1.08]), k = s.cast * (.5 + power * .7 + Math.sin(t * 17) * .08);
      put(r.orb, mul(frame(o, t * 5, t * 2.3), model(0, 0, 0, 0, k, k, k)), 1);
    }
    if (alive > .05) {
      const k = alive * (1 + s.cast * .15), w = k * (1 - s.cast * .15);
      put(r.halo, mul(frame([pelvisPos[0], hipY + .55 + Math.sin(t * 1.7) * .08, pelvisPos[2]], t * (1.1 + s.cast * 3.5)), model(0, 0, 0, 0, w, k, w)), 1);
    }
  }

  drawAura(put, skin?.aura, t, alive);
  if (pose.team !== undefined) drawBanner(put, pose.team, chestAt([0, .5, -.36]), chestYaw, t, move, fall);

  /* ---- cloth, rebuilt at 60Hz however fast the screen runs ---- */
  const stale = t - s.clothT >= .016 || t < s.clothT;
  if (stale) s.clothT = t;
  if (r.skirt) drawSkirt(r, s, pelvisM, legs, hipYaw + twist, ph, move, put, stale || !s.cloth[1]);
  if (r.tabard) drawTabard(r, s, pelvisM, legs, ph, move, put, stale || !s.cloth[1]);
  drawCape(r, s, chestM, chestYaw, t, move, put, stale || !s.cloth[0]);
}

function drawBeast(cls, x, y, z, yaw, pose, alpha) {
  const skin = pose.skin, r = beastOf(pose.form, skin?.armour), s = stateFor(cls, pose);
  const claws = clawsOf(skin?.enchant), beat = Math.floor(pose.t * 10) % BEATS;
  if (!s.again) {
    const dt = s.dt;
    s.move = approach(s.move, clamp(pose.speed || 0), 14, dt);
    s.air = approach(s.air, pose.air ? 1 : 0, 13, dt);
    s.atk += dt;
    if ((pose.swing || 0) > s.swing + .25) { s.atk = 0; s.count++; }
    s.swing = pose.swing || 0; s.spell = pose.spell;
    s.dead = pose.dead > 0 ? s.dead + dt : 0;
    dashStep(s, pose);
  }
  const t = pose.t, dk = smooth(s.dead / .34), alive = 1 - dk, move = s.move * alive * (1 - s.air), idle = (1 - move) * alive;
  const cyc = (pose.walk || 0) / TAU * (pose.form === 'bear' ? 1.15 : .9), bear = pose.form === 'bear';
  const hit = s.atk < .42 && alive ? Math.sin(clamp(s.atk / .42) * Math.PI) : 0, hand = s.count % 2 ? 1 : -1;
  const breathe = Math.sin(t * 2.1) * idle;
  const rear = bear ? hit * .42 : -hit * .12, lunge = bear ? hit * .2 : hit * .55;
  const h = lerp(r.h + Math.sin(cyc * TAU * 2) * r.bob * move + breathe * .015 - s.dash * .04, r.h * .9, dk);
  const bodyM = frame([0, h, lunge], 0, -Math.cos(cyc * TAU) * r.rock * move - rear - s.air * .16);
  const root = rootFor(s, x + Math.cos(yaw) * dk * r.h * r.scale * .8, y - dk * r.h * r.scale * .42, z - Math.sin(yaw) * dk * r.h * r.scale * .8, yaw, r.scale, dk * 1.45);
  const put = (me, local, glow = 0) => draw(me, mulInto(scratch, root, local), glow, alpha);
  put(r.body, bodyM);
  if (r.extra) put(r.extra, bodyM);
  if (r.bodyGlow) put(r.bodyGlow, bodyM, .7);
  const headM = frame(apply(bodyM, r.neck), Math.sin(t * .8) * .22 * idle, breathe * .04 + Math.sin(cyc * TAU * 2 + 1) * .09 * move + rear * .7 + dk * .7 + hit * .15, dk * .3);
  put(r.head, headM);
  put(r.headGlow, headM, 1);
  /* tail: a chain that sways and trails */
  let joint = apply(bodyM, r.rump);
  for (let i = 0; i < r.tails; i++) {
    const m = frame(joint, Math.sin(t * 2.4 - i * .8) * (.14 + .06 * i) * alive,
      r.tails > 1 ? -.55 + i * .34 + move * .2 + Math.sin(cyc * TAU - i) * .2 * move : -.2 + Math.sin(cyc * TAU * 2) * .25 * move);
    put(r.tail, m);
    joint = apply(m, [0, 0, -.38]);
  }
  /* legs: front left, front right, back left, back right */
  for (let i = 0; i < 4; i++) {
    const isFront = i < 2, sd = i % 2 ? -1 : 1, at = isFront ? r.front : r.back;
    const u = (cyc + r.phase[i]) % 1, stance = .5;
    let go, up;
    if (u < stance) { go = 1 - 2 * u / stance; up = 0; }
    else { const k = (u - stance) / (1 - stance); go = -Math.cos(k * Math.PI); up = Math.sin(k * Math.PI); }
    let foot = [sd * (at[0] + .04), .15 + up * r.lift * move, at[2] + go * r.stride * move + lunge * .3];
    if (s.air > .01) foot = mix(foot, [sd * at[0], h - r.l1 * 1.1, at[2] + (isFront ? .5 : -.55)], s.air);
    if (isFront && hit) {
      if (bear) foot = mix(foot, [sd * (at[0] + .15), .4 + hit * .9, at[2] + .85], hit);
      else if (sd === hand) foot = mix(foot, [sd * .12, h * .85, at[2] + 1.15], hit);
    }
    if (dk) foot = mix(foot, [sd * at[0] * 1.5, h - (r.l1 + r.l2) * .7, at[2] + (isFront ? .35 : -.35)], dk);
    const hip = apply(bodyM, [sd * at[0], at[1], at[2]]);
    const [knee, end] = ik(hip, foot, r.l1, r.l2, [sd * .1, 0, isFront ? -1 : 1]);
    put(isFront ? r.upF : r.upB, limb(hip, knee, [0, 0, 1]));
    const shank = limb(knee, end, [0, 0, 1]);
    put(r.lo, shank);
    /* an enchanted druid's front claws carry the glow */
    if (claws && isFront) put(claws[beat], mul(shank, model(0, -r.l2, .08, 0, 1, 1, 1)), 1);
  }
  drawAura(put, skin?.aura, t, alive);
  if (pose.team !== undefined) drawBanner(put, pose.team, apply(bodyM, r.flag), 0, t, move, dk * .6);
}

function drawCape(r, s, chestM, yaw, t, move, put, fresh) {
  if (!fresh) return put(s.cloth[0].me(), identity);
  const c = r.cape, buf = s.cloth[0] || (s.cloth[0] = cloth()), o = buf.data;
  o.length = 0;
  const rows = 8, cols = c.cols, seg = c.len / rows;
  const back = [-Math.sin(yaw), 0, -Math.cos(yaw)], across = [Math.cos(yaw), 0, -Math.sin(yaw)];
  c.strips.forEach((offset, n) => {
    const grid = [];
    let spine = apply(chestM, [offset, r.chest - .02, c.z]);
    for (let i = 0; i <= rows; i++) {
      const k = i / rows;
      if (i) {
        /* each row hangs a little more freely than the one above, with a travelling ripple */
        const a = clamp(.06 + s.cape * (.45 + k * .75) + Math.sin(t * (5 + move * 6) - i * .85 + n * 2) * (.025 + move * .13) * k, -.02, 1.5);
        spine = mad([spine[0], spine[1] - Math.cos(a) * seg, spine[2]], back, Math.sin(a) * seg);
        spine = mad(spine, across, offset * .12 * (1 + Math.sin(t * 3 + i + n * 3) * .5));
        if (spine[1] < .07) spine = [spine[0] + back[0] * seg * .5, .07, spine[2] + back[2] * seg * .5];
      }
      const half = lerp(c.top, c.bottom, Math.pow(k, .8));
      const row = [];
      for (let j = 0; j <= cols; j++) {
        const q = j / cols * 2 - 1;
        /* wraps the shoulders at the top, falls into folds below; ragged hem */
        const depth = c.strips.length > 1 ? 0 : -q * q * .16 * (1 - k) + Math.cos(j * Math.PI) * .07 * k + Math.sin(t * 6 + j * 1.7) * .05 * move * k;
        const rag = i === rows ? (j % 2 ? .02 : -.2) : 0;
        const p = mad(mad(spine, across, q * half), back, depth);
        row.push([p[0], Math.max(.05, p[1] + rag), p[2]]);
      }
      grid.push(row);
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const col = i === rows - 1 ? c.edge : c.outer;
      sheet(o, grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1], j % 2 ? col : shade(col, .84), c.inner);
    }
  });
  put(buf.flush(), identity);
}

/* long coat: rings of points pushed out so the legs never poke through; open at the front */
function drawSkirt(r, s, pelvisM, legs, yaw, ph, move, put, fresh) {
  if (!fresh) return put(s.cloth[1].me(), identity);
  const c = r.skirt, buf = s.cloth[1] || (s.cloth[1] = cloth()), o = buf.data;
  o.length = 0;
  const n = 14, open = .3, waist = apply(pelvisM, [0, .08, 0]);
  const levels = [[0, .29, .24], [.28, .37, .32], [.56, .46, .41], [.8, .54, .5], [.9, .57, .53]];
  const down = Math.max(.1, waist[1] - .2);
  const rings = levels.map(([k, rx, rz], li) => {
    const y = waist[1] - k * down;
    const trail = k * k * move * .3 * s.fwd;
    const cx = lerp(waist[0], (legs[0].end[0] + legs[1].end[0]) / 2, k * .5), cz = lerp(waist[2], 0, k * .5) - trail;
    const obstacles = [];
    for (const l of legs) for (const [a, b] of [[l.hip, l.knee], [l.knee, l.end]]) if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) obstacles.push(mix(a, b, (a[1] - y) / (a[1] - b[1])));
    return Array.from({ length: n + 1 }, (_, i) => {
      const a = yaw + open + (TAU - open * 2) * i / n, dx = Math.sin(a - yaw), dz = Math.cos(a - yaw);
      let rad = 1 / Math.hypot(dx / rx, dz / rz);
      const sx = Math.sin(a), sz = Math.cos(a);
      for (const p of obstacles) rad = Math.max(rad, (p[0] - cx) * sx + (p[2] - cz) * sz + .17);
      rad += Math.sin(ph * 2 + i * 1.3) * .05 * move * k + (i % 2 ? .025 : -.02) * k;
      const rag = li === levels.length - 1 ? (i % 2 ? -.02 : .07) : 0;
      return [cx + sx * rad, Math.max(.05, y + rag), cz + sz * rad];
    });
  });
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) {
    const front = i === 0 || i === n - 1, hem = k === rings.length - 2;
    const col = hem ? c.trim : front ? c.hem : i % 2 ? c.out : shade(c.out, .82);
    sheet(o, rings[k][i], rings[k + 1][i], rings[k + 1][i + 1], rings[k][i + 1], col, c.in);
  }
  put(buf.flush(), identity);
}

/* war banner tabard: front and back strips that ride on the thighs */
function drawTabard(r, s, pelvisM, legs, ph, move, put, fresh) {
  if (!fresh) return put(s.cloth[1].me(), identity);
  const c = r.tabard, buf = s.cloth[1] || (s.cloth[1] = cloth()), o = buf.data;
  o.length = 0;
  for (const dir of [1, -1]) {
    const top = [-.17, .17].map(x => apply(pelvisM, [x, .05, dir * .3]));
    const kz = (dir > 0 ? Math.max : Math.min)(legs[0].knee[2], legs[1].knee[2]);
    const lowY = Math.max(.25, (legs[0].knee[1] + legs[1].knee[1]) / 2 - .18);
    const hang = apply(pelvisM, [0, -.3, dir * .34])[2];
    const midZ = (dir > 0 ? Math.max : Math.min)(hang, kz * .7 + dir * .22);
    const flap = Math.sin(ph * 2 + dir) * .09 * move;
    const cy = (top[0][1] + top[1][1]) / 2;
    const a = [-.2, .2].map((x, i) => [top[i][0] + x * .12, lerp(cy, lowY, .5), midZ]);
    const b = [-.21, .21].map((x, i) => [top[i][0] + x * .2, lowY, midZ + flap - dir * .03]);
    const tip = [(b[0][0] + b[1][0]) / 2, lowY - .18, midZ + flap];
    sheet(o, top[0], a[0], a[1], top[1], c.out, c.out);
    sheet(o, a[0], b[0], b[1], a[1], c.out, c.out);
    sheet(o, b[0], tip, tip, b[1], c.trim, c.trim);
  }
  put(buf.flush(), identity);
}

/* build every model up front, so the first shift or new class does not hitch the fight */
for (const cls in makers) rigOf(cls);
for (const form in beastMakers) beastOf(form);
bannerOf(0); bannerOf(1);
