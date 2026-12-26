// Every glow, spark, decal, ribbon and flash goes into one vertex buffer and is drawn with one call.
// Blending is premultiplied: a shape adds light, unless it is marked SOLID, when it covers what is behind.
import { gl, program, restore } from './gl.js';

export const GLOW = 0, DOT = 1, RING = 2, FLARE = 3, RUNE = 4, SMOKE = 5, STREAK = 6, SHARD = 7, RIBBON = 8, WAVE = 9, FILL = 10, HEX = 11, CRACK = 12;
export const SOLID = 16;

const MAXQ = 9000, STRIDE = 10;
const data = new Float32Array(MAXQ * 4 * STRIDE);
const index = new Uint16Array(MAXQ * 6);
for (let i = 0; i < MAXQ; i++) index.set([0, 1, 2, 0, 2, 3].map(k => i * 4 + k), i * 6);
const vbo = gl.createBuffer(), ibo = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);

const prog = program(`
attribute vec3 p; attribute vec2 uv; attribute vec4 col; attribute float shape;
uniform mat4 vp; varying vec2 v; varying vec4 c; varying float s;
void main(){ v=uv; c=col; s=shape; gl_Position=vp*vec4(p,1.); }`, `
varying vec2 v; varying vec4 c; varying float s; uniform float t;
float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*23758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float band(float d,float at,float w){ float k=(d-at)/w; return exp(-k*k); }
void main(){
  float solid=step(15.5,s), k=floor(s-solid*16.+.5), d=length(v), m=0.;
  if(k<.5){ m=max(1.-d,0.); m*=m; }
  else if(k<1.5) m=smoothstep(1.,.15,d);
  else if(k<2.5) m=(band(d,.84,.07)+band(d,.84,.2)*.35)*step(d,1.);
  else if(k<3.5) m=max(1.-d,0.)*(.05/(abs(v.x*v.y)+.05))+max(1.-d*3.,0.);
  else if(k<4.5){ float a=atan(v.x,v.y)/6.28318;
    m=band(d,.93,.03)+band(d,.72,.02)+band(d,.34,.02)
      +step(.62,hash(floor(vec2(a*36.,d*14.))))*step(.75,d)*step(d,.89)*.8
      +band(abs(fract(a*6.)-.5),0.,.025/max(d,.1))*step(.34,d)*step(d,.72)*.7;
    m*=step(d,1.); }
  else if(k<5.5){ float n=noise(v*2.6+c.r*9.)*.65+noise(v*6.)*.35; m=max(1.-d,0.)*smoothstep(.15,.8,n)*1.8; }
  else if(k<6.5){ float w=max(1.-abs(v.y),0.); m=w*w*smoothstep(-1.,.8,v.x)*smoothstep(1.,.75,v.x); }
  else if(k<7.5){ float q=abs(v.x)+abs(v.y)*2.6; m=smoothstep(1.,.85,q)*(.55+.45*step(0.,v.y))+band(q,.95,.08)*.7; }
  else if(k<8.5){ float w=max(1.-abs(v.y),0.); m=w*w+band(v.y,.55,.12); }
  else if(k<9.5) m=smoothstep(.25,.95,d)*smoothstep(1.,.93,d);
  else if(k<10.5) m=1.;
  else if(k<11.5){ vec2 q=abs(v); float h=max(q.x*.866+q.y*.5,q.y); m=band(h,.86,.04)+band(h,.66,.02)*.6+step(h,.86)*.12; }
  else if(k<12.5){ float a=atan(v.x,v.y); float j=noise(vec2(d*7.,a*2.))*.5;
    m=band(abs(fract(a*1.273+j*.35)-.5),0.,.02/max(d,.08))*(1.-d)*step(d,1.)*1.6+max(.35-d,0.); }
  else m=smoothstep(.55,1.45,d);
  m*=c.a;
  vec3 rgb=c.rgb;
  if(solid<.5) rgb=mix(rgb,vec3(1.),clamp(m-.75,0.,.6));
  m=min(m,1.);
  gl_FragColor=vec4(rgb*m,m*solid);
}`, ['p', 'uv', 'col', 'shape']);
const uVP = gl.getUniformLocation(prog, 'vp');

/* ---------- immediate quads ---------- */
let n = 0;
// camera axes, set each frame
export const cam = { rx: 1, rz: 0, ux: 0, uy: 1, uz: 0, fx: 0, fy: 0, fz: 1, x: 0, y: 0, z: 0 };
// Height of the floor under whatever is being drawn: everything drawn or spawned is raised by it.
let lift = 0;
export const setLift = h => lift = h;
function vert(o, x, y, z, u, v, r, g, b, a, s) {
  data[o] = x; data[o + 1] = y + lift; data[o + 2] = z; data[o + 3] = u; data[o + 4] = v;
  data[o + 5] = r; data[o + 6] = g; data[o + 7] = b; data[o + 8] = a; data[o + 9] = s;
}
// quad from a centre and two half-axes
function axes(x, y, z, ax, ay, az, bx, by, bz, c, a, s) {
  if (n >= MAXQ || a <= 0.003) return;
  const o = n++ * 4 * STRIDE, r = c[0], g = c[1], bl = c[2];
  vert(o, x - ax - bx, y - ay - by, z - az - bz, -1, -1, r, g, bl, a, s);
  vert(o + 10, x + ax - bx, y + ay - by, z + az - bz, 1, -1, r, g, bl, a, s);
  vert(o + 20, x + ax + bx, y + ay + by, z + az + bz, 1, 1, r, g, bl, a, s);
  vert(o + 30, x - ax + bx, y - ay + by, z - az + bz, -1, 1, r, g, bl, a, s);
}
// camera-facing
export function bill(shape, x, y, z, size, c, a, rot = 0, sy = 1) {
  const co = Math.cos(rot) * size, si = Math.sin(rot) * size;
  axes(x, y, z, cam.rx * co + cam.ux * si, cam.uy * si, cam.rz * co + cam.uz * si,
    (cam.ux * co - cam.rx * si) * sy, cam.uy * co * sy, (cam.uz * co - cam.rz * si) * sy, c, a, shape);
}
// lying on the ground
export function flat(shape, x, y, z, radius, c, a, rot = 0) {
  const co = Math.cos(rot) * radius, si = Math.sin(rot) * radius;
  axes(x, y, z, co, 0, -si, si, 0, co, c, a, shape);
}
// a stretched quad from tail to head, turned to face the camera
export function line(shape, x1, y1, z1, x2, y2, z2, width, c, a) {
  const dx = (x2 - x1) / 2, dy = (y2 - y1) / 2, dz = (z2 - z1) / 2;
  const mx = x1 + dx, my = y1 + dy, mz = z1 + dz, vx = mx - cam.x, vy = my + lift - cam.y, vz = mz - cam.z;
  let sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx;
  const l = Math.hypot(sx, sy, sz);
  if (l < 1e-6) return;
  const k = width / l;
  axes(mx, my, mz, dx, dy, dz, sx * k, sy * k, sz * k, c, a, shape);
}
// one segment of a ribbon: inner and outer points at both ends, with their own alpha
export function ribbon(ix, iy, iz, ox, oy, oz, a0, jx, jy, jz, px, py, pz, a1, c, shape = RIBBON) {
  if (n >= MAXQ) return;
  const o = n++ * 4 * STRIDE, r = c[0], g = c[1], b = c[2];
  vert(o, ix, iy, iz, 0, -1, r, g, b, a0, shape);
  vert(o + 10, jx, jy, jz, 0, -1, r, g, b, a1, shape);
  vert(o + 20, px, py, pz, 0, 1, r, g, b, a1, shape);
  vert(o + 30, ox, oy, oz, 0, 1, r, g, b, a0, shape);
}
export function screen(c, a, shape = FILL) {
  lift = 0;
  const d = 1.2, s = 2.4;
  axes(cam.x + cam.fx * d, cam.y + cam.fy * d, cam.z + cam.fz * d, cam.rx * s, 0, cam.rz * s, cam.ux * s, cam.uy * s, cam.uz * s, c, a, shape);
}

/* the edge darkening: a frame of quads that leaves the untouched middle of the screen unshaded */
const HOLE = .38;
export function vignette(c, a, shape) {
  lift = 0;
  if (n + 4 > MAXQ) return;
  const d = 1.2, s = 2.4;
  const put = (o, u, v) => vert(o, cam.x + cam.fx * d + (cam.rx * u + cam.ux * v) * s, cam.y + cam.fy * d + cam.uy * v * s, cam.z + cam.fz * d + (cam.rz * u + cam.uz * v) * s, u, v, c[0], c[1], c[2], a, shape);
  const out = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) {
    const p = out[i], q = out[(i + 1) % 4], o = n++ * 4 * STRIDE;
    put(o, p[0], p[1]); put(o + 10, q[0], q[1]); put(o + 20, q[0] * HOLE, q[1] * HOLE); put(o + 30, p[0] * HOLE, p[1] * HOLE);
  }
}

/* ---------- pooled particles ---------- */
const MAXP = 2600, F = 18;
const P = new Float32Array(MAXP * F);
let head = 0;
export const BILL = 0, VEL = 1, GROUND = 2;
export function spawn(shape, x, y, z, vx, vy, vz, life, s0, s1, c, a = 1, gravity = 0, drag = 0, mode = BILL, rot = 0, spin = 0) {
  const o = head * F; head = (head + 1) % MAXP;
  P[o] = x; P[o + 1] = y + lift; P[o + 2] = z; P[o + 3] = vx; P[o + 4] = vy; P[o + 5] = vz;
  P[o + 6] = 0; P[o + 7] = life; P[o + 8] = s0; P[o + 9] = s1; P[o + 10] = a; P[o + 11] = gravity;
  P[o + 12] = drag; P[o + 13] = shape + 32 * mode; P[o + 14] = rot; P[o + 15] = spin;
  // colour is kept as a palette index so nothing is allocated per particle
  P[o + 16] = paletteIndex(c);
}
const palette = [];
function paletteIndex(c) { let i = c.id; if (i === undefined) { i = c.id = palette.length; palette.push(c); } return i; }
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);

export function updateParticles(dt) {
  for (let i = 0; i < MAXP; i++) {
    const o = i * F, life = P[o + 7];
    if (!life) continue;
    const age = P[o + 6] += dt;
    if (age >= life) { P[o + 7] = 0; continue; }
    const damp = Math.max(0, 1 - P[o + 12] * dt);
    const vx = P[o + 3] *= damp, vz = P[o + 5] *= damp;
    const vy = P[o + 4] = P[o + 4] * damp - P[o + 11] * dt;
    const x = P[o] += vx * dt, z = P[o + 2] += vz * dt;
    let y = P[o + 1] += vy * dt;
    const code = P[o + 13], mode = code >> 5, shape = code & 31;
    if (y < 0.05 && P[o + 11] > 0) { y = P[o + 1] = 0.05; P[o + 4] = -vy * 0.3; }
    const k = age / life, size = P[o + 8] + (P[o + 9] - P[o + 8]) * k;
    const alpha = P[o + 10] * Math.min(1, (1 - k) * 2.2) * Math.min(1, 0.25 + age * 14);
    const c = palette[P[o + 16]], rot = P[o + 14] + P[o + 15] * age;
    if (mode === BILL) bill(shape, x, y, z, size, c, alpha, rot);
    else if (mode === GROUND) flat(shape, x, y, z, size, c, alpha, rot);
    else {
      const s = 0.055 + size * 0.02;
      line(shape, x - vx * s, y - vy * s, z - vz * s, x, y, z, size, c, alpha);
    }
  }
}
export function clearParticles() { P.fill(0); }

/* ---------- frame ---------- */
export function beginParticles() { n = 0; }
export function flushParticles(vp) {
  if (!n) return;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n * 4 * STRIDE));
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 40, 12);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 20);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 40, 36);
  gl.uniformMatrix4fv(uVP, false, vp);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_SHORT, 0);
  gl.depthMask(true); gl.disable(gl.BLEND);
  restore();
}
