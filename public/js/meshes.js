// Small meshes used by spell effects.
import { prism, box, quad, tri, part } from './gl.js';
const gem=(a,b)=>part(t=>{prism(t,0,0,-.5,0,0,.5,6,a);prism(t,0,0,0,.5,.5,0,6,b);});
/* a smooth-enough ball for shields */
function ball(c){return part(t=>{const p=(i,j)=>{const a=i/20*6.2832,b=j/12*3.1416-1.5708;return[Math.cos(b)*Math.sin(a),Math.sin(b),Math.cos(b)*Math.cos(a)];};
  for(let i=0;i<20;i++)for(let j=0;j<12;j++)quad(t,p(i,j),p(i+1,j),p(i+1,j+1),p(i,j+1),c);});}
export const meshes={
  orb:gem([.55,.92,1],[.85,1,1]), fire:gem([1,.45,.08],[1,.8,.3]), arcane:gem([.7,.35,1],[.9,.7,1]), gold:gem([1,.75,.2],[1,.95,.6]),
  blood:gem([.7,.05,.05],[1,.2,.15]),
  redRing:ringMesh([1,.18,.12]), greenRing:ringMesh([.25,1,.3]), iceRing:ringMesh([.6,.9,1]), goldRing:ringMesh([1,.85,.3]),
  shadow:part(t=>prism(t,0,0,0,.01,.9,.9,12,[0,0,0])),
  calf:part(t=>{const w=[.92,.9,.86],k=[.2,.16,.16];box(t,0,.9,0,.95,.75,1.5,w);box(t,.2,1.1,-.2,.6,.4,.5,k);box(t,0,1.4,.9,.6,.6,.6,w);box(t,0,1.28,1.25,.42,.3,.16,[.95,.6,.6]);
    for(const x of[-.3,.3]){for(const z of[-.5,.5])box(t,x,.3,z,.2,.6,.2,k);box(t,x,1.8,.85,.12,.25,.12,[.8,.75,.6]);}}),
  sprite:part(t=>{prism(t,0,0,0,.7,0,.42,6,[.4,.75,1]);prism(t,0,0,.7,1.1,.42,.15,6,[.75,.95,1]);for(const s of[-1,1])prism(t,s*.6,0,.45,.9,.14,0,4,[.6,.9,1]);}),
  /* a pointed ice crystal, one unit tall, standing on its base */
  spike:part(t=>{const n=5,p=(i,r,y)=>{const a=i/n*6.2832;return[Math.sin(a)*r,y,Math.cos(a)*r];};
    for(let i=0;i<n;i++){const col=[[.5,.82,1],[.72,.93,1],[.36,.66,.95],[.86,.98,1],[.45,.76,1]][i];
      quad(t,p(i,.5,0),p(i+1,.5,0),p(i+1,.38,.66),p(i,.38,.66),col);tri(t,p(i,.38,.66),p(i+1,.38,.66),[.06,1,0],col);}}),
  ball:ball([.45,.75,1]), ballGold:ball([1,.82,.4]), ballShadow:ball([.55,.25,.9]),
};
function ringMesh(c){return part(t=>{for(let i=0;i<32;i++){const a=i/32*6.2832,b=(i+1)/32*6.2832,p=(q,r)=>[Math.sin(q)*r,0,Math.cos(q)*r];quad(t,p(a,1.15),p(a,1.4),p(b,1.4),p(b,1.15),c);}});}
