// Frame setup and projection; re-exports what the game needs.
import { canvas, gl, U, mul, perspective, lookAt, model, draw, program, restore } from './gl.js';
import { drawArena } from './arena.js';
import { cam, beginParticles, flushParticles } from './particles.js';
export { meshes } from './meshes.js';
export { drawCharacter } from './characters.js';
export { canvas, draw, model };

export let view={W:1,H:1,vp:null};
export function resize(){const s=Math.min(devicePixelRatio||1,1.25);canvas.width=innerWidth*s|0;canvas.height=innerHeight*s|0;view.W=innerWidth;view.H=innerHeight;gl.viewport(0,0,canvas.width,canvas.height);}

const FOV=.95;
/* ---------- dusk sky with far ridges, drawn behind everything ---------- */
const sky=program(`
attribute vec3 p; uniform vec3 f,r,u; varying vec3 ray;
void main(){ ray=f+r*p.x+u*p.y; gl_Position=vec4(p.xy,0.,1.); }`,`
varying vec3 ray; uniform float t;
float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*23758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
void main(){
  vec3 d=normalize(ray); float h=d.y; vec2 flat2=normalize(d.xz);
  vec3 col=mix(vec3(.95,.38,.16),vec3(.33,.11,.25),smoothstep(-.02,.13,h));
  col=mix(col,vec3(.055,.05,.14),smoothstep(.1,.45,h));
  float sun=max(dot(flat2,normalize(vec2(-.45,.89))),0.);
  col+=vec3(.55,.24,.08)*pow(sun,9.)*(1.-smoothstep(0.,.3,h));
  float cl=noise(flat2*3.+vec2(h*22.,t*.01))*.6+noise(flat2*9.+vec2(h*50.,0.))*.4;
  col=mix(col,col*.55+vec3(.11,.04,.09),smoothstep(.45,.75,cl)*smoothstep(.02,.12,h)*(1.-smoothstep(.2,.4,h)));
  vec2 sp=vec2(atan(d.x,d.z)*90.,h*150.); float star=step(.985,hash(floor(sp)));
  col+=vec3(.8,.8,1.)*star*smoothstep(.55,.1,length(fract(sp)-.5))*smoothstep(.15,.4,h)*(.6+.4*sin(t*2.+hash(floor(sp))*40.));
  float far=.075+noise(flat2*4.)*.13+noise(flat2*13.)*.035;
  float near=.04+noise(flat2*6.+9.)*.09+noise(flat2*24.)*.02;
  col=mix(col,vec3(.17,.08,.17),step(h,far));
  col=mix(col,vec3(.08,.045,.09),step(h,near));
  if(h<0.) col=mix(vec3(.08,.045,.09),vec3(.03,.02,.04),smoothstep(0.,.2,-h));
  gl_FragColor=vec4(col,1.);
}`,['p']);
const uf=gl.getUniformLocation(sky,'f'),ur=gl.getUniformLocation(sky,'r'),uu=gl.getUniformLocation(sky,'u'),ut=gl.getUniformLocation(sky,'t');
const tri=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,tri);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),gl.STATIC_DRAW);

export function beginFrame(eye,target,time){
  const aspect=view.W/view.H,th=Math.tan(FOV/2);
  view.vp=mul(perspective(FOV,aspect,.5,220),lookAt(eye,target));
  let fx=target[0]-eye[0],fy=target[1]-eye[1],fz=target[2]-eye[2];const l=Math.hypot(fx,fy,fz)||1;fx/=l;fy/=l;fz/=l;
  const h=Math.hypot(fx,fz)||1,rx=-fz/h,rz=fx/h;
  cam.x=eye[0];cam.y=eye[1];cam.z=eye[2];cam.fx=fx;cam.fy=fy;cam.fz=fz;cam.rx=rx;cam.rz=rz;
  cam.ux=-rz*fy;cam.uy=rz*fx-rx*fz;cam.uz=rx*fy;
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST);gl.useProgram(sky);
  gl.uniform3f(uf,fx,fy,fz);gl.uniform3f(ur,rx*th*aspect,0,rz*th*aspect);gl.uniform3f(uu,cam.ux*th,cam.uy*th,cam.uz*th);gl.uniform1f(ut,time);
  gl.bindBuffer(gl.ARRAY_BUFFER,tri);gl.disableVertexAttribArray(1);gl.disableVertexAttribArray(2);gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,3);
  restore();
  gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  gl.uniformMatrix4fv(U.vp,false,view.vp);gl.uniform3fv(U.eye,eye);gl.uniform1f(U.t,time);
  gl.uniform1f(U.surf,0);gl.uniform1f(U.fres,0);gl.uniform4f(U.tint,0,0,0,0);gl.uniform4f(U.rim,0,0,0,0);
  beginParticles();
  drawArena(time);
}
export function endFrame(){flushParticles(view.vp);}
export function blend(on){if(on){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);}else{gl.depthMask(true);gl.disable(gl.BLEND);}}
export function project(x,y,z){const v=view.vp,w=v[3]*x+v[7]*y+v[11]*z+v[15];
  return[((v[0]*x+v[4]*y+v[8]*z+v[12])/w*.5+.5)*view.W,(.5-(v[1]*x+v[5]*y+v[9]*z+v[13])/w*.5)*view.H,w];}
