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
const model=(x,y,z,ry=0,sx=1,sy=1,sz=1,rx=0)=>{
  const c=Math.cos(ry),s=Math.sin(ry),cx=Math.cos(rx),sn=Math.sin(rx);
  return new Float32Array([c*sx,0,-s*sx,0, s*sn*sy,cx*sy,c*sn*sy,0, s*cx*sz,-sn*sz,c*cx*sz,0, x,y,z,1]);
};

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

/* ---------- shader: sun + two torches + fog ---------- */
function sh(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}
const prog=gl.createProgram();
gl.attachShader(prog,sh(gl.VERTEX_SHADER,`
attribute vec3 p,n,c; uniform mat4 vp,m; varying vec3 vc,wp,wn;
void main(){ vec4 w=m*vec4(p,1.); wp=w.xyz; wn=mat3(m)*n; vc=c; gl_Position=vp*w; }`));
gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,`
precision mediump float; varying vec3 vc,wp,wn; uniform vec3 eye; uniform float t,glow,alpha;
vec3 torch(vec3 at,vec3 N){ vec3 d=at-wp; float l=length(d); float f=.9+.1*sin(t*11.+at.x);
  return vec3(1.,.52,.18)*max(dot(N,d/l),0.)*f*14./(10.+l*l*.35); }
void main(){
  vec3 N=normalize(wn);
  float sun=max(dot(N,normalize(vec3(.4,.8,.3))),0.);
  vec3 light=vec3(.34,.34,.46)+vec3(1.,.88,.68)*sun*.85+torch(vec3(-17.,5.,-17.),N)+torch(vec3(17.,5.,17.),N)
             +torch(vec3(17.,5.,-17.),N)+torch(vec3(-17.,5.,17.),N);
  vec3 col=mix(vc*light,vc,glow);
  float fog=clamp((length(wp-eye)-45.)/75.,0.,.8);
  gl_FragColor=vec4(mix(col,vec3(.13,.10,.16),fog),alpha);
}`));
gl.linkProgram(prog);gl.useProgram(prog);
const A={p:gl.getAttribLocation(prog,'p'),n:gl.getAttribLocation(prog,'n'),c:gl.getAttribLocation(prog,'c')};
const U={};for(const k of['vp','m','eye','t','glow','alpha'])U[k]=gl.getUniformLocation(prog,k);
function draw(me,m,glow=0,alpha=1){
  gl.bindBuffer(gl.ARRAY_BUFFER,me.b);
  [A.p,A.n,A.c].forEach((a,i)=>{gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,36,i*12);});
  gl.uniformMatrix4fv(U.m,false,m);gl.uniform1f(U.glow,glow);gl.uniform1f(U.alpha,alpha);
  gl.drawArrays(gl.TRIANGLES,0,me.n);
}


export const part=f=>{const t=[];f(t);return mesh(t);};
export { canvas, gl, U, mul, perspective, lookAt, model, tri, quad, prism, box, mesh, draw };
