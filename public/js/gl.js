const canvas = document.getElementById('gl');
const gl = canvas.getContext('webgl', { antialias:true, powerPreference:'high-performance' });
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
const torchGLSL=TORCHES.map(([x,z])=>`light+=torch(vec3(${x.toFixed(2)},4.6,${z.toFixed(2)}),N);`).join('');
const SPAN=58;
const prog=program(`
attribute vec3 p,n,c; uniform mat4 vp,m; varying vec3 vc,wp,wn;
void main(){ vec4 w=m*vec4(p,1.); wp=w.xyz; wn=mat3(m)*n; vc=c; gl_Position=vp*w; }`,`
varying vec3 vc,wp,wn; uniform vec3 eye; uniform float t,glow,alpha,surf,fres;
uniform vec4 tint,rim; uniform vec4 lp[4]; uniform vec3 lc[4]; uniform sampler2D ground;
float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*23758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
vec3 torch(vec3 at,vec3 N){ vec3 d=at-wp; float l=length(d); float f=.9+.1*sin(t*11.+at.x)+.05*sin(t*23.+at.z);
  return vec3(1.,.5,.17)*(.35+.65*max(dot(N,d/l),0.))*f*16./(9.+l*l*.42); }
vec3 masonry(){
  float along=(atan(wp.x,wp.z)*30.)+(wp.x+wp.z)*.15;
  vec2 q=vec2(along*.55,wp.y*1.25); q.x+=mod(floor(q.y),2.)*.5;
  vec2 f=fract(q); float e=min(min(f.x,1.-f.x)*1.8,min(f.y,1.-f.y)*.8);
  float m=smoothstep(.02,.09,e), h=hash(floor(q));
  float grain=noise(vec2(along,wp.y)*3.)*.6+noise(vec2(along,wp.y)*9.)*.4;
  vec3 col=vc*(.65+h*.45+grain*.4)*(.45+.55*m);
  return col*(.55+.45*smoothstep(0.,2.2,wp.y));
}
void main(){
  vec3 N=normalize(wn), V=normalize(eye-wp);
  if(dot(N,V)<0.) N=-N;
  if(fres>0.){
    float f=pow(1.-abs(dot(N,V)),2.);
    float hex=abs(sin(wp.y*5.+t*2.))*abs(sin((wp.x+wp.z)*5.)*sin((wp.x-wp.z)*5.));
    gl_FragColor=vec4(vc*(f*1.3+.08+hex*.25*fres)*alpha,1.); return;
  }
  vec3 ember=vec3(0.), albedo=vc;
  if(surf>1.5) albedo=masonry();
  else if(surf>.5){ vec4 g=texture2D(ground,wp.xz/${SPAN.toFixed(1)}+.5); albedo=g.rgb;
    ember=vec3(1.,.34,.06)*g.a*(.22+.08*sin(t*1.8-length(wp.xz)*.7)); }
  float sun=max(dot(N,normalize(vec3(-.45,.75,.35))),0.);
  vec3 light=mix(vec3(.26,.2,.24),vec3(.34,.4,.62),N.y*.5+.5)+vec3(1.,.82,.62)*sun*.72;
  if(surf>.5&&surf<1.5) light+=vec3(1.,.5,.17)*smoothstep(17.,28.,length(wp.xz))*.3; /* floor: the braziers' pools are drawn as glows */
  else{ ${torchGLSL} }
  for(int i=0;i<4;i++){ vec3 d=lp[i].xyz-wp; float l=length(d), k=max(1.-l/lp[i].w,0.);
    light+=lc[i]*k*k*(.4+.6*max(dot(N,d/max(l,.001)),0.)); }
  vec3 col=mix(albedo*light,albedo,glow)+ember;
  col+=rim.rgb*rim.a*pow(1.-max(dot(N,V),0.),2.5);
  col=mix(col,tint.rgb,tint.a);
  float fog=clamp((length(wp-eye)-30.)/80.,0.,.75);
  vec3 haze=mix(vec3(.23,.12,.13),vec3(.09,.08,.17),clamp(wp.y/18.,0.,1.));
  col=mix(col,haze,fog*(1.-glow*.6));
  col=col/(1.+max(col-.8,0.)*.6);
  gl_FragColor=vec4(col,alpha);
}`,['p','n','c']);

/* paint the floor into a texture at start-up */
const SIZE=2048;
function bakeFloor(){
  const p=program(`attribute vec2 p; varying vec2 v; void main(){ v=p; gl_Position=vec4(p,0.,1.); }`,`
varying vec2 v;
float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*23758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
/* concentric flagstones around a sunburst inlay */
vec4 flags(vec3 wp){
  float r=length(wp.xz), a=atan(wp.x,wp.z)/6.28318+.5;
  float ring=floor(r/2.6), count=max(6.,floor((ring+.5)*5.)), u=a*count+hash(vec2(ring,3.)), id=floor(u);
  float ex=min(fract(u),1.-fract(u))*6.28318*r/count, ez=min(fract(r/2.6),1.-fract(r/2.6))*2.6;
  float wob=noise(wp.xz*2.3)*.07, edge=smoothstep(.03,.14,min(ex,ez)-wob);
  float h=hash(vec2(ring,mod(id,count)));
  float grain=noise(wp.xz*1.1)*.55+noise(wp.xz*4.7)*.3+noise(wp.xz*13.)*.15;
  vec3 base=mix(vec3(.21,.19,.22),vec3(.36,.31,.29),h)*(.62+grain*.75);
  base*=.38+.62*edge; base+=vec3(.05,.04,.03)*smoothstep(.14,.2,min(ex,ez)-wob)*(1.-smoothstep(.2,.32,min(ex,ez)-wob));
  float crack=1.-smoothstep(.0,.035,abs(noise(wp.xz*.55+7.)-.5));
  base*=1.-crack*.35*step(.55,noise(wp.xz*.17));
  /* inlay */
  float spoke=abs(fract(a*12.)-.5), rays=step(3.1,r)*step(r,6.2)*(1.-smoothstep(.04,.07,spoke*(r*.22)*(.25+(6.2-r)*.09)));
  float rings=(1.-smoothstep(.05,.11,abs(r-6.6)))+(1.-smoothstep(.05,.11,abs(r-2.7)))+(1.-smoothstep(.02,.07,abs(r-7.1)))+(1.-smoothstep(.04,.1,abs(r-25.6)));
  float inlay=clamp(rays+rings,0.,1.)*edge;
  base=mix(base,vec3(.46,.33,.17)*(.7+grain*.6),inlay);
  float ember=inlay*.55*step(r,8.)+crack*step(.72,noise(wp.xz*.13+3.))*.8*edge;
  base*=1.-.35*smoothstep(23.,28.,r);
  return vec4(base,ember);
}
void main(){ gl_FragColor=flags(vec3(v.x,0.,v.y)*${(SPAN/2).toFixed(1)}); }`,['p']);
  const tex=gl.createTexture(),fb=gl.createFramebuffer(),b=gl.createBuffer();
  gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,SIZE,SIZE,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
  gl.viewport(0,0,SIZE,SIZE);gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,3);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);gl.deleteBuffer(b);gl.deleteProgram(p);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const aniso=gl.getExtension('EXT_texture_filter_anisotropic');
  if(aniso)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,8);
  gl.viewport(0,0,canvas.width,canvas.height);
}
bakeFloor();
gl.useProgram(prog);
const U={};for(const k of['vp','m','eye','t','glow','alpha','surf','fres','tint','rim','lp','lc'])U[k]=gl.getUniformLocation(prog,k);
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
export { canvas, gl, U, mul, perspective, lookAt, model, setModel, tri, quad, prism, box, mesh, draw, program, restore, TORCHES };
