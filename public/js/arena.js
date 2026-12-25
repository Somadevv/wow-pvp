// The arena: static scenery and brazier flames.
import { PILLARS } from './sim.js';
import { tri, quad, prism, box, mesh, part, draw, model } from './gl.js';
/* ---------- the arena: one static mesh, one draw call ---------- */
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const shade=(c,v)=>{const k=1-v/2+rnd()*v;return[c[0]*k,c[1]*k,c[2]*k];};
const world=[],R=28;
for(let x=-R;x<R;x+=2.5)for(let z=-R;z<R;z+=2.5){
  const d=Math.hypot(x+1.25,z+1.25);if(d>R)continue;
  const base=d<6?[.45,.27,.2]:d<7.6?[.55,.45,.25]:[.36,.32,.3];
  box(world,x+1.25,-.3+rnd()*.05,z+1.25,2.38,.6,2.38,shade(base,.34));
}
prism(world,0,0,-1.2,-.34,R+2,R+2,32,[.08,.06,.07]);
/* outer wall, banners, crowd tiers */
for(let i=0;i<40;i++){
  const a=i/40*Math.PI*2,s=Math.sin(a),c=Math.cos(a);
  const seg=(r,y0,y1,col)=>{const h=Math.PI/40*1.03,p=(q,rr,y)=>[Math.sin(q)*rr,y,Math.cos(q)*rr];
    quad(world,p(a+h,r,y0),p(a-h,r,y0),p(a-h,r,y1),p(a+h,r,y1),col);
    quad(world,p(a+h,r,y1),p(a-h,r,y1),p(a-h,r+3,y1),p(a+h,r+3,y1),shade(col,.1));};
  seg(R+.5,0,3,shade([.34,.28,.27],.25));
  seg(R+3.5,3,5.5,shade([.25,.2,.22],.25));
  seg(R+6.5,5.5,8,shade([.17,.13,.17],.25));
  for(let k=0;k<3;k++){const q=a+(rnd()-.5)*.12,rr=R+4.5+(rnd()<.5?0:3),y=rr>R+6?8:5.5;
    box(world,Math.sin(q)*rr,y+.5,Math.cos(q)*rr,.6,1,.6,[.2+rnd()*.5,.15+rnd()*.3,.15+rnd()*.4]);}
  if(i%4===0){const col=i%8?[.55,.1,.12]:[.12,.22,.55];
    prism(world,s*(R+.3),c*(R+.3),0,6,.7,.55,6,[.3,.25,.24]);
    box(world,s*(R-.45),3.4,c*(R-.45),.9,2.6,.25,col);
    box(world,s*(R-.6),3.6,c*(R-.6),.35,.35,.1,[.85,.68,.25]);}
}
/* four pillars */

for(const{x,z}of PILLARS){
  prism(world,x,z,0,.7,3,2.7,8,shade([.3,.26,.26],.1),Math.PI/8);
  for(let k=0;k<6;k++)prism(world,x,z,.7+k*1.25,1.9+k*1.25,2.15-rnd()*.12,2.1-rnd()*.12,8,shade([.46,.4,.37],.22),Math.PI/8+rnd()*.05);
  prism(world,x,z,8.2,9,2.2,2.8,8,[.34,.28,.28],Math.PI/8);
  prism(world,x,z,9,10.4,.5,0,4,[.85,.66,.25]);
}
/* braziers */
const TORCH=[[-17,-17],[17,17],[17,-17],[-17,17]];
for(const[x,z]of TORCH){prism(world,x,z,0,3.4,.45,.3,6,[.2,.17,.16]);prism(world,x,z,3.4,4.2,.5,1.1,8,[.45,.33,.14]);}
const worldMesh=mesh(world);


const flame=part(t=>{prism(t,0,0,0,.4,0,.55,6,[1,.45,.08]);prism(t,0,0,.4,1.4,.55,0,6,[1,.75,.2]);});

export function drawArena(time){
  draw(worldMesh,model(0,0,0));
  for(const[x,z]of TORCH)draw(flame,model(x,4,z,time*3,1,1+Math.sin(time*13+x)*.18,1),1);
}
