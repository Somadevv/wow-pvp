import { textures, SPAN, SUN } from './envtex.js';
const canvas = document.getElementById('gl');
const gl = canvas.getContext('webgl', { antialias:true, stencil:true, powerPreference:'high-performance' });
if (!gl) document.body.textContent = 'This game needs WebGL.';

/* ---------- tiny maths ---------- */
const mul=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o;};
const perspective=(f,asp,n,fa)=>{const t=1/Math.tan(f/2);return new Float32Array([t/asp,0,0,0,0,t,0,0,0,0,(fa+n)/(n-fa),-1,0,0,2*fa*n/(n-fa),0]);};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>{const l=Math.hypot(...a)||1;return[a[0]/l,a[1]/l,a[2]/l];};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const lookAt=(e,c)=>{const z=norm(sub(e,c)),x=norm(cross([0,1,0],z)),y=cross(z,x);return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,e),-dot(y,e),-dot(z,e),1]);};
/* writes a model matrix into o, so per-frame drawing need not allocate */
function setModel(o,x,y,z,ry=0,sx=1,sy=1,sz=1,rx=0){
  const c=Math.cos(ry),s=Math.sin(ry),cx=Math.cos(rx),sn=Math.sin(rx);
  o[0]=c*sx;o[1]=0;o[2]=-s*sx;o[3]=0; o[4]=s*sn*sy;o[5]=cx*sy;o[6]=c*sn*sy;o[7]=0;
  o[8]=s*cx*sz;o[9]=-sn*sz;o[10]=c*cx*sz;o[11]=0; o[12]=x;o[13]=y;o[14]=z;o[15]=1;
  return o;
}
const model=(x,y,z,ry,sx,sy,sz,rx)=>setModel(new Float32Array(16),x,y,z,ry,sx,sy,sz,rx);

/* ---------- geometry: flat-shaded, vertex colours ---------- */
function tri(out,a,b,c,col){const n=norm(cross(sub(b,a),sub(c,a)));for(const p of[a,b,c])out.push(p[0],p[1],p[2],n[0],n[1],n[2],col[0],col[1],col[2]);}
function quad(out,a,b,c,d,col){tri(out,a,b,c,col);tri(out,a,c,d,col);}
/* frustum prism centred on x,z from y0 to y1 */
function prism(out,x,z,y0,y1,r0,r1,n,col,rot=0){
  const ring=(r,y)=>Array.from({length:n},(_,i)=>{const a=rot+i/n*Math.PI*2;return[x+Math.sin(a)*r,y,z+Math.cos(a)*r];});
  const b=ring(r0,y0),t=ring(r1,y1);
  for(let i=0;i<n;i++){const j=(i+1)%n;quad(out,b[i],b[j],t[j],t[i],col);tri(out,[x,y1,z],t[i],t[j],col);tri(out,[x,y0,z],b[j],b[i],col);}
}
function box(out,x,y,z,w,h,d,col){prism(out,0,0,y-h/2,y+h/2,Math.SQRT1_2,Math.SQRT1_2,4,col,Math.PI/4);
  /* scale and move the unit box just appended */
  for(let i=out.length-4*12*9;i<out.length;i+=9){out[i]=out[i]*w+x;out[i+2]=out[i+2]*d+z;}
}
function mesh(data){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);return{b,n:data.length/9};}

/* ---------- shader: sun, brazier and spell lights, stonework, rim, fog ---------- */
const PREC=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;
function sh(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}
function program(vs,fs,attribs){
  const p=gl.createProgram();
  gl.attachShader(p,sh(gl.VERTEX_SHADER,vs));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,PREC+fs));
  attribs.forEach((a,i)=>gl.bindAttribLocation(p,i,a));
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
  return p;
}
/* braziers stand just outside the playable circle */
const TORCHES=[0,1,2,3,4,5].map(i=>{const a=i/6*Math.PI*2+Math.PI/6;return[Math.sin(a)*27.7,Math.cos(a)*27.7];});
const torchGLSL=TORCHES.map(([x,z],i)=>`light+=torch(vec3(${x.toFixed(2)},4.6,${z.toFixed(2)}),N,flick[${i}]);`).join('');
const prog=program(`
attribute vec3 p,n,c; uniform mat4 vp,m; varying vec3 vc,wp,wn;
void main(){ vec4 w=m*vec4(p,1.); wp=w.xyz; wn=mat3(m)*n; vc=c; gl_Position=vp*w; }`,`
varying vec3 vc,wp,wn; uniform vec3 eye; uniform float t,glow,alpha,surf,fres;
uniform vec4 tint,rim; uniform vec4 lp[4]; uniform vec3 lc[4];
uniform sampler2D ground,lightmap,blocks,rock,cloth;
/* the flicker is worked out once a frame on the CPU, not at every pixel */
uniform float flick[6];
vec3 torch(vec3 at,vec3 N,float f){ vec3 d=at-wp; float l2=dot(d,d);
  return vec3(1.25,.6,.18)*(.25+.75*max(dot(N,d)*inversesqrt(l2),0.))*f*17./(8.+l2*.5); }
void main(){
  vec3 N=normalize(wn), V=normalize(eye-wp);
  if(dot(N,V)<0.) N=-N;
  /* cut away whatever stands outside the arena between the camera and the fight */
  if(wp.y>.4&&length(wp.xz)>27.2&&length(eye.xz)>22.&&dot(normalize(wp.xz),normalize(eye.xz))>.45) discard;
  if(fres>0.){
    float f=pow(1.-abs(dot(N,V)),2.);
    float hex=abs(sin(wp.y*5.+t*2.))*abs(sin((wp.x+wp.z)*5.)*sin((wp.x-wp.z)*5.));
    gl_FragColor=vec4(vc*(f*1.3+.08+hex*.25*fres)*alpha,1.); return;
  }
  vec3 ember=vec3(0.), albedo=vc, fire=vec3(0.);
  float day=1.;
  /* where this surface lies on a flat sheet: tops from above, walls along their own face */
  vec2 q=abs(N.y)>.7?wp.xz:vec2(dot(wp.xz,normalize(vec2(-N.z,N.x)+1e-5)),wp.y);
  bool floorStone=surf>.5&&surf<1.5;
  if(floorStone){
    vec2 uv=wp.xz/SPAN+.5;
    vec4 g=texture2D(ground,uv), l=texture2D(lightmap,uv);
    vec3 fine=texture2D(rock,wp.xz*.23).rgb*2.;
    albedo=g.rgb*mix(vec3(1.),fine,.42);
    day=l.r;
    fire=vec3(1.25,.55,.13)*l.g*(.9+.1*flick[0]);
    ember=vec3(1.,.36,.05)*g.a*(.75+.3*sin(t*1.8-length(wp.xz)*.7));
  }
  else if(surf>1.5&&surf<2.5) albedo=vc*texture2D(blocks,q*.25).rgb*2.3;
  else if(surf>2.5&&surf<3.5) albedo=vc*texture2D(rock,q*.27).rgb*2.3;
  else if(surf>3.5&&surf<4.5) albedo=vc*mix(vec3(1.),texture2D(rock,q*.55).rgb*2.,.6);
  else if(surf>4.5) albedo=texture2D(cloth,vec2((vc.r+vc.b)*.5,vc.g)).rgb;
  /* everything built darkens towards its foot */
  if(surf>1.5&&surf<4.5) albedo*=.55+.45*smoothstep(-.1,1.9,wp.y);
  float sun=max(dot(N,normalize(SUN)),0.);
  vec3 light=mix(vec3(.3,.19,.27),vec3(.33,.38,.6),N.y*.5+.5)*mix(.75,1.,day)+vec3(1.12,.86,.56)*sun*.82*day;
  if(floorStone) light+=fire;
  else{ TORCHES }
  for(int i=0;i<4;i++){ vec3 d=lp[i].xyz-wp; float l=length(d), k=max(1.-l/lp[i].w,0.);
    light+=lc[i]*k*k*(.4+.6*max(dot(N,d/max(l,.001)),0.)); }
  vec3 col=mix(albedo*light,albedo,glow)+ember;
  col+=rim.rgb*rim.a*pow(1.-max(dot(N,V),0.),2.5);
  col=mix(col,tint.rgb,tint.a);
  float far=clamp((length(wp-eye)-38.)/75.,0.,.82);
  float low=smoothstep(.5,-3.,wp.y)*.6+smoothstep(32.,62.,length(wp.xz))*.35;
  vec3 haze=mix(vec3(.3,.13,.16),vec3(.11,.1,.24),clamp(wp.y/16.,0.,1.));
  col=mix(col,haze,clamp(far+low,0.,.9)*(1.-glow*.6));
  col=col/(1.+max(col-.82,0.)*.55);
  gl_FragColor=vec4(col,alpha);
}`.replace('SPAN',SPAN.toFixed(1)).replace('normalize(SUN)',`normalize(vec3(${SUN}))`).replace('TORCHES',torchGLSL),['p','n','c']);

/* hand-painted textures, on units 4-8 so that nobody else's bindings disturb them */
const art=textures(gl);
gl.viewport(0,0,canvas.width,canvas.height);
gl.useProgram(prog);
const UNITS={ground:4,lightmap:5,blocks:6,rock:7,cloth:8};
for(const[k,i]of Object.entries(UNITS))gl.uniform1i(gl.getUniformLocation(prog,k),i);
const bindArt=(unit,tex)=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex);gl.activeTexture(gl.TEXTURE0);};
bindArt(4,art.floor);bindArt(6,art.blocks);bindArt(7,art.rock);bindArt(8,art.banners);
const setLightMap=tex=>bindArt(5,tex);
const U={};for(const k of['vp','m','eye','t','glow','alpha','surf','fres','tint','rim','lp','lc','flick'])U[k]=gl.getUniformLocation(prog,k);
let bound=null,lastGlow=null,lastAlpha=null;
/* call after another program has been in use */
function restore(){gl.useProgram(prog);bound=null;gl.enableVertexAttribArray(0);gl.enableVertexAttribArray(1);gl.enableVertexAttribArray(2);gl.disableVertexAttribArray(3);}
restore();
function draw(me,m,glow=0,alpha=1){
  if(bound!==me){
    bound=me;gl.bindBuffer(gl.ARRAY_BUFFER,me.b);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,36,0);gl.vertexAttribPointer(1,3,gl.FLOAT,false,36,12);gl.vertexAttribPointer(2,3,gl.FLOAT,false,36,24);
  }
  gl.uniformMatrix4fv(U.m,false,m);if(glow!==lastGlow)gl.uniform1f(U.glow,lastGlow=glow);
  if(alpha!==lastAlpha)gl.uniform1f(U.alpha,lastAlpha=alpha);
  gl.drawArrays(gl.TRIANGLES,0,me.n);
}


export const part=f=>{const t=[];f(t);return mesh(t);};
export { setLightMap, canvas, gl, U, mul, perspective, lookAt, model, setModel, tri, quad, prism, box, mesh, draw, program, restore, TORCHES };
