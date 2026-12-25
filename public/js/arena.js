// The arena: a sunken ring of old stone. Static geometry is batched into three meshes; flames and embers are particles.
import { PILLARS } from './sim.js';
import { gl, U, tri, quad, prism, box, mesh, draw, model, TORCHES } from './gl.js';
import { spawn, rand, bill, flat, GLOW, SMOKE, SOLID, DOT } from './particles.js';

let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const shade=(c,v)=>{const k=1-v/2+rnd()*v;return[c[0]*k,c[1]*k,c[2]*k];};
const floor=[],stone=[],trim=[],lit=[];
const R=28,TAU=Math.PI*2;
const at=(a,r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r];
for(let i=0;i<64;i++){const a=i/64*TAU,b=(i+1)/64*TAU;tri(floor,[0,0,0],at(a,R+.6,0),at(b,R+.6,0),[.3,.27,.27]);}

/* one curved block of wall between two angles */
function arc(out,a0,a1,r0,r1,y0,y1,col){
  quad(out,at(a0,r0,y0),at(a1,r0,y0),at(a1,r0,y1),at(a0,r0,y1),col);
  quad(out,at(a0,r0,y1),at(a1,r0,y1),at(a1,r1,y1),at(a0,r1,y1),col);
  quad(out,at(a0,r0,y0),at(a0,r0,y1),at(a0,r1,y1),at(a0,r1,y0),col);
  quad(out,at(a1,r0,y0),at(a1,r1,y0),at(a1,r1,y1),at(a1,r0,y1),col);
}
const N=48;
for(let i=0;i<N;i++){
  const a0=i/N*TAU,a1=(i+1)/N*TAU,mid=(a0+a1)/2,w=a1-a0;
  arc(stone,a0,a1,R+.6,R+2.2,0,3.2,[.44,.36,.34]);
  arc(trim,a0,a1,R+.4,R+2.4,3.2,3.55,shade([.4,.31,.27],.15));
  arc(trim,a0,a1,R+.35,R+.7,0,.45,shade([.26,.2,.2],.2));
  for(const k of[.14,.62])arc(stone,a0+w*k,a0+w*(k+.24),R+.6,R+1.5,3.55,4.25,[.38,.3,.3]);
  /* stepped stands behind */
  arc(stone,a0,a1,R+4.5,R+7,0,5.6,shade([.24,.18,.22],.1));
  arc(stone,a0,a1,R+9,R+11,0,8.2,shade([.17,.12,.18],.1));
  if(rnd()<.45)arc(trim,a0+w*.2,a0+w*.8,R+9,R+10,8.2,9+rnd()*2.6,shade([.16,.11,.17],.2));
  if(i%4===2){
    /* banner with a plain lozenge */
    const col=i%8===2?[.52,.08,.1]:[.1,.2,.48],hw=w*.3;
    arc(trim,mid-hw,mid+hw,R+.45,R+.55,1.15,3.2,col);
    tri(trim,at(mid-hw,R+.45,1.15),at(mid+hw,R+.45,1.15),at(mid,R+.45,.55),col);
    const g=[.9,.68,.24],c=at(mid,R+.38,2.25),s=at(mid-w*.14,R+.38,2.25),e=at(mid+w*.14,R+.38,2.25);
    tri(trim,s,[c[0],2.85,c[2]],e,g);tri(trim,s,e,[c[0],1.65,c[2]],g);
    arc(trim,mid-w*.4,mid+w*.4,R+.3,R+.6,3.02,3.18,[.6,.45,.2]);
  }
  if(i%4===0){
    const x=Math.sin(a0)*(R+2.4),z=Math.cos(a0)*(R+2.4),tall=(i%8===0)?9.5:6.2;
    prism(trim,x,z,0,tall*.55,1.05,.85,6,shade([.36,.28,.29],.15),a0);
    prism(trim,x,z,tall*.55,tall*.62,1.15,1.15,6,[.42,.32,.27],a0);
    prism(trim,x,z,tall*.62,tall,.75,.4,6,shade([.3,.23,.27],.15),a0);
    const cc=i%8===0?[1,.55,.2]:[.45,.7,1];
    prism(lit,x,z,tall+.15,tall+.75,0,.42,4,cc,a0);prism(lit,x,z,tall+.75,tall+1.7,.42,0,4,cc,a0);
  }
  /* rubble at the foot of the wall */
  if(rnd()<.7){const a=mid+rand0()*.05,x=Math.sin(a)*(R+.1),z=Math.cos(a)*(R+.1),s=.18+rnd()*.3;
    prism(trim,x,z,0,s,s*1.4,s*.5,5,shade([.3,.25,.25],.3),rnd()*6);}
}
function rand0(){return rnd()-.5;}
/* pillars: banded octagonal stone with a lit rune course */
for(const{x,z}of PILLARS){
  const rot=Math.PI/8;
  prism(trim,x,z,0,.45,2.95,2.85,8,[.3,.24,.24],rot);
  prism(trim,x,z,.45,1.0,2.7,2.4,8,[.42,.33,.29],rot);
  prism(stone,x,z,1.0,6.9,2.2,1.95,8,[.52,.43,.39],rot);
  prism(trim,x,z,3.4,3.75,2.24,2.22,8,[.38,.29,.25],rot);
  prism(lit,x,z,3.5,3.62,2.29,2.29,8,[.95,.42,.12],rot);
  prism(trim,x,z,6.9,7.4,2.05,2.55,8,[.44,.34,.3],rot);
  prism(trim,x,z,7.4,7.9,2.55,2.4,8,[.3,.23,.24],rot);
  for(let k=0;k<8;k++){
    const a=rot+k/8*TAU;
    box(trim,x+Math.sin(a)*2.12,8.15+(k%3)*.18,z+Math.cos(a)*2.12,.55,.5+(k%3)*.35,.55,shade([.36,.28,.27],.2));
    const b=a+TAU/16;
    box(lit,x+Math.sin(b)*2.06,2.25,z+Math.cos(b)*2.06,.11,.7+(k%2)*.25,.11,[.98,.5,.15]);
    if(k%2)prism(trim,x+Math.sin(a)*2.75,z+Math.cos(a)*2.75,0,.35+rnd()*.35,.34,.12,5,shade([.33,.27,.26],.3),a);
  }
}
for(const[x,z]of TORCHES){
  prism(trim,x,z,0,.5,.85,.7,8,[.3,.23,.22]);
  prism(trim,x,z,.5,3.3,.36,.26,6,[.2,.15,.15]);
  prism(trim,x,z,3.3,4.05,.4,1.0,8,[.5,.34,.14]);
  prism(lit,x,z,4.05,4.14,.86,.86,8,[1,.5,.12]);
}
const floorMesh=mesh(floor),stoneMesh=mesh(stone),trimMesh=mesh(trim),litMesh=mesh(lit);
const ID=model(0,0,0);

export function drawArena(){
  gl.uniform1f(U.surf,1);draw(floorMesh,ID);
  gl.uniform1f(U.surf,2);draw(stoneMesh,ID);
  gl.uniform1f(U.surf,0);draw(trimMesh,ID);draw(litMesh,ID,.92);
}

const FIRE=[1,.42,.08],HOT=[1,.75,.28],SOOT=[.06,.04,.05],POOL=[1,.45,.12],MOTE=[1,.55,.2],CRYS_W=[1,.5,.2],CRYS_C=[.4,.65,1],MIST=[.5,.3,.36];
let owed=0,mistOwed=0;
export function arenaFx(time,dt){
  owed+=dt*60;
  const ticks=Math.min(3,owed|0);owed-=owed|0;
  for(let i=0;i<TORCHES.length;i++){
    const x=TORCHES[i][0],z=TORCHES[i][1],f=Math.sin(time*13+i*2)*.5+Math.sin(time*7.3+i)*.5;
    bill(GLOW,x,4.7,z,2.6+f*.2,POOL,.55);
    bill(GLOW,x,4.45,z,1,HOT,.9);
    flat(GLOW,x*.93,.04,z*.93,5.5+f*.3,POOL,.2);
    for(let k=0;k<ticks;k++){
      spawn(GLOW,x+rand(-.5,.5),4.2,z+rand(-.5,.5),rand(-.3,.3),rand(1.6,3.2),rand(-.3,.3),rand(.3,.6),rand(.45,.7),.08,Math.random()<.4?HOT:FIRE,.85);
      if(Math.random()<.05)spawn(DOT,x,4.6,z,rand(-1,1),rand(2,4),rand(-1,1),rand(1,2),.07,.03,HOT,1,-.4,.3);
      if(Math.random()<.04)spawn(SMOKE+SOLID,x,5.3,z,rand(-.2,.4),1.2,rand(-.2,.2),2.4,.4,1.6,SOOT,.35);
    }
  }
  for(let i=0;i<N;i+=4){
    const a=i/N*TAU,tall=(i%8===0)?9.5:6.2;
    bill(GLOW,Math.sin(a)*(R+2.4),tall+.8,Math.cos(a)*(R+2.4),1.8+Math.sin(time*2+i)*.2,i%8===0?CRYS_W:CRYS_C,.4);
  }
  if(ticks&&Math.random()<.35){const a=rand(TAU),r=Math.sqrt(Math.random())*27;
    spawn(DOT,Math.sin(a)*r,rand(.1,1),Math.cos(a)*r,rand(-.3,.3),rand(.2,.8),rand(-.3,.3),rand(3,6),.05,.02,MOTE,.8);}
  if((mistOwed+=dt)>.25){mistOwed=0;const a=rand(TAU),r=rand(18,27);
    spawn(SMOKE+SOLID,Math.sin(a)*r,.5,Math.cos(a)*r,rand(-.3,.3),0,rand(-.3,.3),7,2,4,MIST,.1);}
}
