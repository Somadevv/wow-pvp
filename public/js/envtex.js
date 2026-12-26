// Hand-painted textures, painted in code at start-up: flagstones, dressed blocks, weathered rock, banners, and each
// map's floor light map. Stone textures hold colour/2, so paint can brighten a surface as well as darken it.
// All original work; nothing is downloaded. Takes the GL context so that gl.js can call it while starting.
export const SPAN = 58;
export const SUN = [-.45, .75, .35];

const NOISE = `
precision highp float;
varying vec2 v;
float hash(vec2 p){ p=fract(p*vec2(.1031,.11369)); p+=dot(p,p.yx+19.19); return fract((p.x+p.y)*p.x); }
vec2 hash2(vec2 p){ return vec2(hash(p),hash(p+37.7)); }
/* value noise that repeats every "per" cells */
float pnoise(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 a=mod(i,per),b=mod(i+1.,per);
  return mix(mix(hash(a),hash(vec2(b.x,a.y)),f.x),mix(hash(vec2(a.x,b.y)),hash(b),f.x),f.y); }
float noise(vec2 p){ return pnoise(p,vec2(4096.)); }
float fbm(vec2 p,vec2 per){ return pnoise(p,per)*.55+pnoise(p*2.,per*2.)*.3+pnoise(p*4.,per*4.)*.15; }
/* nearest cell: xy = its id, z = distance to its border, n = direction towards that border */
vec3 cells(vec2 x,vec2 per,out vec2 n){
  vec2 p=floor(x),f=fract(x),mg=vec2(0.),mr=vec2(0.); float md=8.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)); vec2 o=hash2(mod(p+g,per))*.8+.1; vec2 r=g+o-f; float d=dot(r,r); if(d<md){md=d;mr=r;mg=g;} }
  md=8.; n=vec2(0.,1.);
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){ vec2 g=mg+vec2(float(i),float(j)); vec2 o=hash2(mod(p+g,per))*.8+.1; vec2 r=g+o-f;
    if(dot(mr-r,mr-r)>.00001){ float d=dot(.5*(mr+r),normalize(r-mr)); if(d<md){md=d;n=normalize(r-mr);} } }
  return vec3(mod(p+mg,per),md);
}
`;

/* dressed stone: four courses in a tile four units square */
const BLOCKS = NOISE + `
void main(){
  vec2 q=v*4.;
  vec2 warp=vec2(fbm(v*8.,vec2(8.)),fbm(v*8.+3.,vec2(8.)))-.5;
  q+=warp*.11;
  float row=mod(floor(q.y),4.), fy=fract(q.y);
  float n=2.+floor(hash(vec2(row,5.))*2.), x=q.x/4.*n+hash(vec2(row,9.));
  float cell=mod(floor(x),n), fx=fract(x), w=4./n;
  vec2 id=vec2(cell,row);
  float l=fx*w, r=(1.-fx)*w, b=fy, t=1.-fy;
  float e=min(min(l,r),min(b,t));
  float h=hash(id+2.), h2=hash(id+11.);
  vec3 col=mix(vec3(.86,.72,.64),vec3(1.12,.95,.76),h);
  col=mix(col,vec3(.78,.74,.9),step(.7,h2)*.8);
  /* broad brush strokes and speckle */
  float brush=fbm(vec2(v.x*10.+v.y*6.,v.y*26.-v.x*8.),vec2(4096.));
  brush=fbm(v*vec2(12.,28.)+id*3.,vec2(12.,28.));
  col*=.78+.45*brush;
  col*=.9+.2*pnoise(v*128.,vec2(128.));
  /* painted bevels: light catches the top, shadow gathers underneath */
  float top=1.-smoothstep(.05,.17,t), side=1.-smoothstep(.04,.13,l), under=1.-smoothstep(.04,.22,b), right=1.-smoothstep(.04,.13,r);
  col+=vec3(.55,.42,.24)*top*(.6+.6*brush)+vec3(.22,.17,.1)*side;
  col*=1.-under*.42-right*.22;
  col*=.82+.3*fy;
  /* cracks and chips */
  float cr=1.-smoothstep(0.,.022,abs(fbm(v*10.+id,vec2(10.))-.5));
  col*=1.-cr*.45*step(.55,hash(id+23.));
  float chip=smoothstep(.66,.72,fbm(v*24.,vec2(24.)))*(1.-smoothstep(.1,.2,e));
  col*=1.-chip*.3;
  /* mortar */
  float gap=smoothstep(.018,.055,e);
  col=mix(vec3(.3,.2,.27)*(.7+.6*brush),col,gap);
  /* moss spilling down from the joints */
  float moss=smoothstep(.56,.72,fbm(v*5.+7.,vec2(5.)))*smoothstep(.55,.0,t*(.6+pnoise(v*vec2(48.,4.),vec2(48.,4.))));
  col=mix(col,vec3(.5,.74,.3)*(.6+.8*pnoise(v*96.,vec2(96.))),moss*.85);
  gl_FragColor=vec4(col*.5,1.);
}`;

/* weathered rock: faceted by hand, lit from the upper left */
const ROCK = NOISE + `
void main(){
  vec2 n,n2; vec2 warp=vec2(fbm(v*7.,vec2(7.)),fbm(v*7.+5.,vec2(7.)))-.5;
  vec3 a=cells(v*4.+warp*.7,vec2(4.),n), b=cells(v*11.+warp*1.4,vec2(11.),n2);
  float brush=fbm(v*vec2(16.,26.),vec2(16.,26.)), big=fbm(v*3.,vec2(3.));
  vec3 col=mix(vec3(.82,.72,.7),vec3(1.14,.98,.8),hash(a.xy));
  col=mix(col,vec3(.8,.78,.98),smoothstep(.45,.7,big));
  col*=.8+.4*brush; col*=.91+.18*pnoise(v*128.,vec2(128.));
  vec2 sun=normalize(vec2(-.5,.8));
  float ea=1.-smoothstep(.02,.16,a.z), eb=1.-smoothstep(.02,.14,b.z);
  col+=vec3(.42,.32,.18)*ea*max(dot(n,sun),0.)+vec3(.2,.16,.1)*eb*max(dot(n2,sun),0.);
  col*=1.-ea*max(-dot(n,sun),0.)*.45-eb*max(-dot(n2,sun),0.)*.2;
  col*=1.-(1.-smoothstep(.006,.028,a.z))*.5*step(.35,fbm(v*5.+1.,vec2(5.)));
  gl_FragColor=vec4(col*.5,1.);
}`;

/* the arena floor, seen from straight above; alpha is the glow of embers under the stone */
const FLOOR = NOISE + `
const vec2 BIG=vec2(4096.);
void main(){
  vec2 wp=v*${(SPAN / 2).toFixed(1)};
  float r=length(wp), a=atan(wp.x,wp.y)/6.28318+.5;
  vec2 warp=vec2(noise(wp*.9),noise(wp*.9+19.))-.5, fine=vec2(noise(wp*3.3),noise(wp*3.3+7.))-.5;
  vec2 sun=normalize(vec2(-.45,.35));
  float brush=noise(wp*vec2(2.1,1.3)+warp*2.)*.5+noise(wp*5.3+warp*3.)*.32+noise(wp*15.)*.18;
  float big=noise(wp*.16+2.)*.65+noise(wp*.4)*.35;
  float e; vec2 en; vec3 col; float ember=0., h, h2;
  if(r>7.4&&r<23.6){
    /* great irregular flags */
    vec2 nn; vec3 c=cells(wp/3.1+warp*.22+fine*.06,BIG,nn);
    e=c.z*3.1; en=nn; h=hash(c.xy+3.); h2=hash(c.xy+41.);
    col=mix(vec3(.37,.27,.24),vec3(.55,.43,.3),h);
    col=mix(col,vec3(.31,.28,.37),step(.66,h2));
    col=mix(col,vec3(.5,.3,.22),step(.9,h));
  } else {
    /* laid rings: a paved border outside, a medallion within */
    float wide=r<3.4?1.7:(r<7.4?2.0:1.45), from=r<3.4?0.:(r<7.4?3.4:23.6);
    float ring=floor((r-from)/wide), mid=from+(ring+.5)*wide;
    float count=r<3.4?8.:floor(mid*6.28318/2.3), u=a*count+hash(vec2(ring+from,3.))+warp.x*.08, id=mod(floor(u),count);
    float ex=(min(fract(u),1.-fract(u)))*6.28318*r/count, fr=fract((r-from)/wide), ez=min(fr,1.-fr)*wide;
    vec2 rad=wp/max(r,.01), tan2=vec2(rad.y,-rad.x);
    e=min(ex,ez)+fine.x*.07;
    en=ex<ez?tan2*(fract(u)>.5?1.:-1.):rad*(fr>.5?1.:-1.);
    h=hash(vec2(ring*7.+from,id)); h2=hash(vec2(id,ring+from+17.));
    col=r>7.4?mix(vec3(.34,.23,.23),vec3(.49,.33,.24),h):mix(vec3(.4,.33,.3),vec3(.52,.43,.34),h);
    col=mix(col,vec3(.29,.25,.34),step(.75,h2));
  }
  col*=.7+.62*brush;
  col*=.86+.28*big;
  float edge=1.-smoothstep(.06,.3,e);
  float lit=dot(en,sun);
  col+=vec3(.26,.19,.1)*edge*max(lit,0.)*(.5+brush);
  col*=1.-edge*max(-lit,0.)*.55;
  /* chips, pits and cracks */
  float pit=smoothstep(.71,.8,noise(wp*3.7+31.));
  col*=1.-pit*.3; col+=vec3(.12,.09,.05)*smoothstep(.71,.8,noise(wp*3.7+31.+sun*.35))*(1.-pit);
  float cr=abs(noise(wp*.62+warp*1.6+7.)-.5);
  float crack=(1.-smoothstep(.004,.022,cr))*smoothstep(.5,.62,noise(wp*.19));
  col*=1.-crack*.62; col+=vec3(.14,.1,.06)*(1.-smoothstep(.022,.05,cr))*smoothstep(.5,.62,noise(wp*.19))*(1.-crack);
  float hot=crack*smoothstep(.6,.74,noise(wp*.11+3.));
  ember=hot; col=mix(col,vec3(1.,.42,.07),hot*.85);
  /* grout, dust and moss in the joints */
  float gap=1.-smoothstep(.025,.085,e);
  vec3 grout=vec3(.13,.08,.11);
  grout=mix(grout,vec3(.45,.3,.16),smoothstep(.5,.75,noise(wp*.35+9.))*.6);
  col=mix(col,grout,gap);
  float damp=smoothstep(13.,26.,r)*.22+noise(wp*.23+5.)*.8+noise(wp*1.4)*.25;
  float moss=smoothstep(.72,.95,damp)*(1.-smoothstep(.0,.42,e+noise(wp*6.)*.22-.1))*smoothstep(8.,14.,r);
  col=mix(col,mix(vec3(.17,.27,.09),vec3(.42,.5,.14),noise(wp*9.))*(.8+.5*brush),moss);
  /* drifted sand */
  float sand=smoothstep(.56,.82,noise(wp*.13+21.)*.8+noise(wp*.9)*.2)*smoothstep(5.,11.,r);
  col=mix(col,vec3(.6,.42,.22)*(.7+.6*noise(wp*14.)*.5+.3*brush),sand*.5*(1.-gap*.4));
  /* ---- the inlaid sigil: an eight-pointed flame in old bronze ---- */
  vec3 bronze=mix(vec3(.55,.34,.11),vec3(.93,.66,.24),noise(wp*2.4)*.7+brush*.4);
  bronze=mix(bronze,vec3(.2,.46,.4),smoothstep(.62,.8,noise(wp*1.3+50.)));
  float k=abs(fract(a*8.)-.5)*2.;
  float star=mix(2.3,6.3,pow(k,2.6)), star2=mix(1.5,3.6,pow(1.-k,3.));
  float body=1.-smoothstep(-.06,.02,r-max(star,star2));
  float rim=1.-smoothstep(.07,.13,abs(r-max(star,star2)));
  float ridge=abs(fract(a*16.)-.5);
  vec3 inl=mix(vec3(.35,.1,.07),vec3(.62,.2,.09),noise(wp*1.9)) * (.7+.6*brush) * (ridge<.25?1.2:.8);
  col=mix(col,inl,body*(1.-gap*.7));
  col=mix(col,bronze,rim);
  float rings=max(max(1.-smoothstep(.16,.22,abs(r-7.4)),1.-smoothstep(.07,.12,abs(r-6.75))),max(1.-smoothstep(.12,.18,abs(r-1.35)),1.-smoothstep(.14,.2,abs(r-23.6))));
  col=mix(col,bronze*(.85+.3*sin(a*502.)*.5),rings);
  col*=1.-.55*(1.-smoothstep(.04,.14,abs(abs(r-7.4)-.3)))-.4*(1.-smoothstep(.04,.14,abs(abs(r-23.6)-.28)));
  /* carved runes between the two outer rings of the medallion */
  float ru=a*44., rid=floor(ru); vec2 g=vec2(fract(ru)-.5,(r-7.02)/.24);
  float glyph=step(abs(g.x),.3)*step(abs(g.y),.8)*step(.45,hash(floor(vec2(g.x*5.,g.y*2.2))+rid*7.));
  col=mix(col,vec3(1.,.72,.3),glyph*.9); ember+=glyph*.45;
  float eye=1.-smoothstep(.85,1.0,r);
  col=mix(col,vec3(1.,.5,.12)*(.7+.5*brush),eye*(1.-smoothstep(.0,.4,abs(noise(wp*2.+warp*2.)-.5))));
  ember+=eye*.6+rim*.12*noise(wp*3.);
  /* soot and grime towards the walls */
  col*=1.-.3*smoothstep(22.,28.5,r);
  float soot=smoothstep(.62,.85,noise(wp*.31+77.));
  col*=1.-soot*.25;
  gl_FragColor=vec4(col,clamp(ember,0.,1.));
}`;

function repeat(gl, tex) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
}

/* run a fragment shader into a new square texture */
export function bake(gl, size, fs, wrap = true) {
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, make(gl.VERTEX_SHADER, `attribute vec2 p; uniform float tile; varying vec2 v; void main(){ v=mix(p,p*.5+.5,tile); gl_Position=vec4(p,0.,1.); }`));
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const tex = gl.createTexture(), fb = gl.createFramebuffer(), b = gl.createBuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  if (!wrap) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.viewport(0, 0, size, size); gl.useProgram(p); gl.uniform1f(gl.getUniformLocation(p, 'tile'), wrap ? 1 : 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteBuffer(b); gl.deleteProgram(p);
  repeat(gl, tex);
  return tex;
}

export function upload(gl, source, wrap = false) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  if (!wrap) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
  repeat(gl, tex);
  return tex;
}

/* two war banners side by side: red and blue cloth, gold trim, a flame device */
function banners() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  [['#c0261c', '#4d0810'], ['#1f56c4', '#0a1248']].forEach(([light, dark], i) => {
    g.save(); g.translate(i * 256, 0); g.beginPath(); g.rect(0, 0, 256, 512); g.clip();
    const grad = g.createLinearGradient(0, 0, 0, 512); grad.addColorStop(0, light); grad.addColorStop(1, dark);
    g.fillStyle = grad; g.fillRect(0, 0, 256, 512);
    /* folds */
    for (let k = 0; k < 4; k++) {
      const x = 30 + k * 66, f = g.createLinearGradient(x - 34, 0, x + 34, 0);
      f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(.35, 'rgba(10,0,20,.42)'); f.addColorStop(.75, 'rgba(255,215,170,.2)'); f.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = f; g.fillRect(x - 34, 0, 68, 512);
    }
    g.lineJoin = 'round';
    g.strokeStyle = '#3a1c04'; g.lineWidth = 30; g.strokeRect(8, 8, 240, 496);
    g.strokeStyle = '#d99a2c'; g.lineWidth = 20; g.strokeRect(12, 12, 232, 488);
    g.strokeStyle = '#ffe08a'; g.lineWidth = 4; g.strokeRect(10, 10, 236, 492);
    for (let y = 30; y < 500; y += 34) for (const x of [13, 243]) { g.fillStyle = '#7a4a10'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
    /* device: a flame inside an eight-sided ring */
    g.translate(128, 235);
    g.beginPath(); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832 + .3927; g[k ? 'lineTo' : 'moveTo'](Math.cos(a) * 90, Math.sin(a) * 90); } g.closePath();
    g.fillStyle = '#1d0c08'; g.fill(); g.strokeStyle = '#3a1c04'; g.lineWidth = 20; g.stroke(); g.strokeStyle = '#e8ac38'; g.lineWidth = 11; g.stroke();
    g.beginPath(); g.moveTo(4, -70); g.bezierCurveTo(8, -34, 56, -18, 50, 26); g.bezierCurveTo(46, 56, 20, 66, 0, 66); g.bezierCurveTo(-28, 66, -50, 46, -46, 16); g.bezierCurveTo(-44, -6, -24, -16, -22, -40); g.bezierCurveTo(-8, -24, -8, -10, 4, -6); g.bezierCurveTo(18, -26, 14, -48, 4, -70);
    const flame = g.createLinearGradient(0, -70, 0, 66); flame.addColorStop(0, '#fff0a0'); flame.addColorStop(1, '#ee5a0c');
    g.fillStyle = flame; g.fill(); g.strokeStyle = '#4a1402'; g.lineWidth = 5; g.stroke();
    g.fillStyle = '#fff6c8'; g.beginPath(); g.ellipse(0, 36, 14, 22, 0, 0, 7); g.fill();
    g.translate(-128, -235);
    /* wear */
    for (let k = 0; k < 900; k++) { g.fillStyle = rnd() < .5 ? 'rgba(10,4,8,.16)' : 'rgba(255,220,180,.09)'; g.fillRect(rnd() * 256, rnd() * 512, 2 + rnd() * 5, 6 + rnd() * 18); }
    const soot = g.createLinearGradient(0, 360, 0, 512); soot.addColorStop(0, 'rgba(0,0,0,0)'); soot.addColorStop(1, 'rgba(14,4,8,.6)'); g.fillStyle = soot; g.fillRect(0, 360, 256, 152);
    g.restore();
  });
  return c;
}

/* What the floor of one map receives: red = daylight (less where something stands), green = firelight. */
export function lightMap(gl, map, torches) {
  const N = 512, k = N / SPAN, px = x => (x + SPAN / 2) * k;
  const layer = paint => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d', { willReadFrequently: true }); paint(g); return { c, g }; };
  const off = [-SUN[0] / SUN[1], -SUN[2] / SUN[1]];
  const shade = layer(g => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
    g.lineCap = 'round';
    /* soft strokes: several widths laid over each other */
    const soft = (x0, z0, x1, z1, r, a) => { for (let i = 0; i < 7; i++) { g.strokeStyle = `rgba(0,0,0,${a / 7})`; g.lineWidth = Math.max(1, (r * 2 + (i - 3) * .32) * k); g.beginPath(); g.moveTo(px(x0), px(z0)); g.lineTo(px(x1) + .01, px(z1)); g.stroke(); } };
    for (const p of map.pillars) {
      soft(p.x, p.z, p.x + off[0] * p.top, p.z + off[1] * p.top, p.r * .9, .62);
      soft(p.x, p.z, p.x, p.z, p.r + .65, .55);
    }
    for (const d of map.decks) { g.fillStyle = 'rgba(0,0,0,.5)'; g.shadowColor = '#000'; g.shadowBlur = 18; g.fillRect(px(d.x0 + 1), px(d.z0 - 1), (d.x1 - d.x0) * k, (d.z1 - d.z0) * k); g.shadowBlur = 0; }
    /* the wall's foot */
    for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = (5 - i * .7) * k; g.beginPath(); g.arc(px(0), px(0), 28.4 * k, 0, 7); g.stroke(); }
  });
  const fire = layer(g => {
    g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'lighter';
    const pool = (x, z, r, a) => { const q = g.createRadialGradient(px(x), px(z), 0, px(x), px(z), r * k); q.addColorStop(0, `rgba(255,255,255,${a})`); q.addColorStop(.45, `rgba(255,255,255,${a * .4})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.arc(px(x), px(z), r * k, 0, 7); g.fill(); };
    for (const [x, z] of torches) pool(x * .94, z * .94, 11, .9);
    pool(0, 0, 9, .28);
  });
  const a = shade.g.getImageData(0, 0, N, N), b = fire.g.getImageData(0, 0, N, N).data;
  for (let i = 0; i < a.data.length; i += 4) { a.data[i + 1] = b[i]; a.data[i + 2] = 0; a.data[i + 3] = 255; }
  shade.g.putImageData(a, 0, 0);
  return upload(gl, shade.c);
}

export function textures(gl) {
  return { floor: bake(gl, 2048, FLOOR, false), blocks: bake(gl, 512, BLOCKS), rock: bake(gl, 512, ROCK), banners: upload(gl, banners()) };
}
