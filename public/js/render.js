// Frame setup and projection; re-exports what the game needs.
import { canvas, gl, U, mul, perspective, lookAt, model, draw } from './gl.js';
import { drawArena } from './arena.js';
export { meshes } from './meshes.js';
export { drawCharacter } from './characters.js';
export { canvas, draw, model };

export let view={W:1,H:1,vp:null};
export function resize(){const s=Math.min(devicePixelRatio||1,1.5);canvas.width=innerWidth*s|0;canvas.height=innerHeight*s|0;view.W=innerWidth;view.H=innerHeight;gl.viewport(0,0,canvas.width,canvas.height);}

export function beginFrame(eye,target,time){
  view.vp=mul(perspective(.95,view.W/view.H,.5,220),lookAt(eye,target));
  gl.clearColor(.13,.10,.16,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);
  gl.uniformMatrix4fv(U.vp,false,view.vp);gl.uniform3fv(U.eye,eye);gl.uniform1f(U.t,time);
  drawArena(time);
}
export function blend(on){if(on){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);}else{gl.depthMask(true);gl.disable(gl.BLEND);}}
export function project(x,y,z){const v=view.vp,w=v[3]*x+v[7]*y+v[11]*z+v[15];
  return[((v[0]*x+v[4]*y+v[8]*z+v[12])/w*.5+.5)*view.W,(.5-(v[1]*x+v[5]*y+v[9]*z+v[13])/w*.5)*view.H,w];}

