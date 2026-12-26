// The arena: a sunken ring of old stone. Static geometry is batched into one mesh per surface; flames and embers are particles.
import { MAPS, ROOM, throughStone, hitsBoxes, solids, slope } from './maps.js';
import { gl, U, tri, quad, prism, box, mesh, draw, model, setModel, setLightMap, TORCHES } from './gl.js';
import { lightMap } from './envtex.js';
import { loadProps, place } from './props.js';
import { spawn, rand, bill, flat, line, cam, GLOW, SMOKE, SOLID, DOT, STREAK } from './particles.js';

let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const shade=(c,v)=>{const k=1-v/2+rnd()*v;return[c[0]*k,c[1]*k,c[2]*k];};
const rand0=()=>rnd()-.5;
/* one batch per surface: see the shader in gl.js */
const floor=[],ground=[],stone=[],rock=[],wood=[],lit=[],cloth=[],decal=[];
const R=28,TAU=Math.PI*2;
const at=(a,r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r];
for(let i=0;i<64;i++){const a=i/64*TAU,b=(i+1)/64*TAU;tri(floor,[0,0,0],at(a,R+.6,0),at(b,R+.6,0),[1,1,1]);}
/* broken ground outside the walls, falling away into the haze */
for(let i=0;i<64;i++){
  const a=i/64*TAU,b=(i+1)/64*TAU,rings=[[R+.6,0],[R+9,-.2],[R+16,-2.5],[R+30,-7],[R+55,-9]];
  for(let k=0;k<rings.length-1;k++){const[r0,y0]=rings[k],[r1,y1]=rings[k+1];quad(ground,at(a,r0,y0),at(b,r0,y0),at(b,r1,y1),at(a,r1,y1),[.34-k*.035,.25-k*.02,.26]);}
}

/* one curved block of wall between two angles */
function arc(out,a0,a1,r0,r1,y0,y1,col){
  quad(out,at(a0,r0,y0),at(a1,r0,y0),at(a1,r0,y1),at(a0,r0,y1),col);
  quad(out,at(a0,r0,y1),at(a1,r0,y1),at(a1,r1,y1),at(a0,r1,y1),col);
  quad(out,at(a0,r0,y0),at(a0,r0,y1),at(a0,r1,y1),at(a0,r1,y0),col);
  quad(out,at(a1,r0,y0),at(a1,r1,y0),at(a1,r1,y1),at(a1,r0,y1),col);
}
/* a lumpy boulder */
function boulder(out,x,y,z,r,col){
  const n=6,top=[x+rand0()*r*.5,y+r*(.55+rnd()*.5),z+rand0()*r*.5];
  const ring=(k,h)=>Array.from({length:n},(_,i)=>{const a=i/n*TAU+rand0()*.6,d=r*k*(.75+rnd()*.5);return[x+Math.sin(a)*d,y+h,z+Math.cos(a)*d];});
  const lo=ring(1,0),hi=ring(.72,r*.45);
  for(let i=0;i<n;i++){const j=(i+1)%n;quad(out,lo[i],lo[j],hi[j],hi[i],col);tri(out,hi[i],hi[j],top,col);}
}
/* a banner hung facing the pit; vertex colour carries the texture coordinate */
function hanging(mid,half,r,y1,y0,team){
  const push=(a,y,u,v,dr)=>{const p=at(a,r+dr,y);cloth.push(p[0],p[1],p[2],-Math.sin(mid),0,-Math.cos(mid),u*.5+team*.5,v,u*.5+team*.5);};
  const cols=4,rows=4;
  const vert=(i,j)=>{const u=i/cols,v=j/rows;let y=y1+(y0-y1)*v;if(j===rows)y-=(1-Math.abs(u*2-1))*.6;
    push(mid-half+u*half*2,y,u,v,Math.sin(u*9.4)*.07*v-v*.12);};
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){vert(i,j);vert(i+1,j);vert(i+1,j+1);vert(i,j);vert(i+1,j+1);vert(i,j+1);}
}

const WARM=[.66,.5,.42],DARK=[.42,.3,.33],CAP=[.72,.58,.46],IRON=[.19,.15,.18],GOLD=[.78,.55,.2],SLATE=[.46,.17,.15];
const N=32;
for(let i=0;i<N;i++){
  const a0=i/N*TAU,a1=(i+1)/N*TAU,mid=(a0+a1)/2,w=a1-a0;
  /* footing, wall, and a heavy coping laid stone by stone */
  arc(rock,a0,a1,R+.3,R+.7,0,.5,shade(DARK,.2));
  arc(stone,a0,a1,R+.6,R+2.2,0,3.2,shade(WARM,.14));
  for(let k=0;k<3;k++)arc(rock,a0+w*k/3+.002,a0+w*(k+1)/3-.002,R+.25+rnd()*.15,R+2.4,3.15,3.55+rnd()*.22,shade(CAP,.25));
  for(const k of[.2,.62])arc(stone,a0+w*k,a0+w*(k+.22),R+.55,R+1.4,3.6,4.3+rnd()*.4,shade(WARM,.2));
  /* buttress with a stepped foot and an iron spike */
  const h=w*.085;
  arc(rock,a0-h*1.35,a0+h*1.35,R+.05,R+.9,0,.8,shade(DARK,.2));
  arc(stone,a0-h,a0+h,R+.2,R+.8,.8,3.4,shade(CAP,.14));
  arc(rock,a0-h*1.25,a0+h*1.25,R+.05,R+1,3.4,3.95,shade(CAP,.2));
  {const p=at(a0,R+.5,0);prism(rock,p[0],p[2],3.95,4.55,.42,.3,4,shade(WARM,.2),a0);prism(wood,p[0],p[2],4.55,5.5,.2,0,4,IRON,a0);}
  if(i%2===0){
    hanging(mid,w*.23,R+.38,3.1,.75,(i>>1)%2);
    arc(wood,mid-w*.29,mid+w*.29,R+.32,R+.55,3.1,3.24,GOLD);
    for(const s of[-1,1]){const p=at(mid+s*w*.29,R+.43,0);prism(wood,p[0],p[2],3.0,3.38,.15,.04,6,GOLD);}
  }else{
    /* barred arch with a fire somewhere behind it */
    const half=w*.2;
    arc(lit,mid-half,mid+half,R+.56,R+.6,.5,2.15,[.34,.1,.04]);
    arc(lit,mid-half*.6,mid+half*.6,R+.54,R+.58,.5,1.3,[.66,.24,.05]);
    for(let k=0;k<=5;k++){const p=at(mid-half+k*half*.4,R+.48,0);prism(wood,p[0],p[2],.45,2.3,.07,.07,4,IRON,mid);}
    arc(wood,mid-half,mid+half,R+.42,R+.56,1.45,1.6,IRON);
    for(const s of[-1,1])arc(rock,mid+s*half-.012,mid+s*half+.012,R+.3,R+.65,.45,2.2,shade(CAP,.2));
    for(let k=0;k<5;k++){const t0=k/5,t1=(k+1)/5,y=t=>2.15+Math.sin(t*Math.PI)*.6;
      arc(rock,mid-half*1.12+t0*half*2.24,mid-half*1.12+t1*half*2.24-.002,R+.28,R+.65,Math.min(y(t0),y(t1)),Math.max(y(t0),y(t1))+.34,shade(CAP,.3));}
  }
  /* terrace and tiers of seats */
  arc(stone,a0,a1,R+2.2,R+4.5,0,2.7,shade(DARK,.15));
  arc(stone,a0,a1,R+4.5,R+7,0,4.6,shade([.38,.26,.33],.12));
  arc(rock,a0,a1,R+4.4,R+4.9,4.6,4.9,shade(DARK,.2));
  arc(stone,a0,a1,R+7,R+9.5,0,6.4,shade([.32,.22,.31],.12));
  arc(rock,a0,a1,R+6.9,R+7.4,6.4,6.7,shade(DARK,.2));
  for(let k=0;k<2;k++)arc(stone,a0+w*k*.5,a0+w*(k*.5+.3),R+9.5,R+11,0,8+rnd()*1.8,shade([.3,.2,.3],.2));
  /* towers: eight round the bowl, slate-capped, windows lit */
  if(i%4===2){
    const x=Math.sin(mid)*(R+12),z=Math.cos(mid)*(R+12),tall=i%8===2?15:11.5;
    prism(stone,x,z,-3,tall,2.6,2.1,8,shade(WARM,.15),mid);
    prism(rock,x,z,tall,tall+.8,2.2,2.8,8,shade(CAP,.2),mid);
    prism(rock,x,z,tall+.8,tall+5.5,2.9,0,8,shade(SLATE,.2),mid);
    prism(wood,x,z,tall+5.2,tall+7,.12,.04,4,IRON);
    for(const[y,dr]of[[tall-2,2.2],[tall-5,2.3]]){const p=at(mid,R+12-dr,0);box(lit,p[0],y,p[2],.5,1.1,.5,[1,.62,.2]);}
  }
  /* spires of raw rock far out */
  for(let k=0;k<2;k++){const a=a0+rnd()*w,d=R+22+rnd()*26,p=at(a,d,0),r=1.5+rnd()*3;
    prism(ground,p[0],p[2],-9,2+rnd()*9,r,r*.3,5,shade([.3,.2,.3],.3),rnd()*6);boulder(ground,p[0]+rand0()*7,-6,p[2]+rand0()*7,2+rnd()*3,shade([.28,.2,.27],.3));}
  for(let k=0;k<3;k++){const p=at(a0+rnd()*w,R+12+rnd()*9,0);boulder(ground,p[0],-.4-(Math.hypot(p[0],p[2])-R-9>0?1.5:0),p[2],.6+rnd()*1.4,shade([.34,.25,.28],.3));}
  /* rubble at the foot of the wall */
  for(let k=0;k<3;k++)if(rnd()<.6){const p=at(a0+rnd()*w,R+.15+rnd()*.3,0);boulder(rock,p[0],0,p[2],.14+rnd()*.3,shade(WARM,.35));}
}
/* braziers: a carved pedestal holding an iron bowl of coals */
for(const[x,z]of TORCHES){
  const a=Math.atan2(x,z);
  prism(rock,x,z,0,.55,1.15,.95,8,shade(DARK,.2),a);
  prism(stone,x,z,.55,2.9,.62,.46,8,shade(CAP,.15),a);
  prism(rock,x,z,2.9,3.35,.55,.78,8,shade(CAP,.2),a);
  prism(wood,x,z,3.35,3.55,.5,.5,8,GOLD,a);
  prism(wood,x,z,3.55,4.1,.55,1.15,10,IRON,a);
  prism(wood,x,z,4.05,4.18,1.2,1.2,10,[.5,.3,.14],a);
  prism(lit,x,z,4.16,4.22,.95,.95,10,[1,.45,.08]);
  for(let k=0;k<6;k++){const q=a+k/6*TAU,px=x+Math.sin(q)*1.12,pz=z+Math.cos(q)*1.12;prism(wood,px,pz,4.0,4.75,.13,0,4,IRON,q);}
  for(let k=0;k<7;k++)boulder(lit,x+rand0()*1.2,4.18,z+rand0()*1.2,.16+rnd()*.14,[.55+rnd()*.45,.14,.02]);
}

/* ---------- what lies about on the floor: low enough to run through ---------- */
function tuft(x,z,s){
  for(let k=0;k<7;k++){
    const a=rnd()*TAU,h=s*(.6+rnd()*.7),dx=Math.sin(a)*s*.45,dz=Math.cos(a)*s*.45,w=s*.1,col=shade(rnd()<.3?[.7,.55,.2]:[.33,.48,.14],.35);
    tri(decal,[x+dz*.15-w,0,z-dx*.15],[x+w,0,z+w],[x+dx,h,z+dz],col);
  }
}
function pebbles(x,z,spread,n,size){for(let k=0;k<n;k++)boulder(decal,x+rand0()*spread,-.02,z+rand0()*spread,size*(.4+rnd()),shade([.55,.42,.36],.4));}
function bone(x,z){
  const a=rnd()*TAU,dx=Math.sin(a)*.4,dz=Math.cos(a)*.4,c=[.86,.76,.56],w=.06,px=Math.cos(a)*w,pz=-Math.sin(a)*w;
  quad(decal,[x-dx-px,.05,z-dz-pz],[x+dx-px,.05,z+dz-pz],[x+dx+px,.05,z+dz+pz],[x-dx+px,.05,z-dz+pz],c);
  for(const s of[-1,1])boulder(decal,x+dx*s,0,z+dz*s,.09,c);
}
for(let i=0;i<150;i++){const p=at(rnd()*TAU,R-.1-rnd()*rnd()*3.2,0);tuft(p[0],p[2],.22+rnd()*.3);}
for(let i=0;i<90;i++){const p=at(rnd()*TAU,R-rnd()*rnd()*6,0);pebbles(p[0],p[2],1.1,3+(rnd()*5|0),.09);}
for(let i=0;i<60;i++){const p=at(rnd()*TAU,4+rnd()*22,0);pebbles(p[0],p[2],.9,2+(rnd()*3|0),.055);}
for(let i=0;i<26;i++){const p=at(rnd()*TAU,8+rnd()*19,0);bone(p[0],p[2]);if(rnd()<.5)bone(p[0]+rand0(),p[2]+rand0());}

/* ---------- barrels, crates and arms on the terrace ---------- */
let clutter=null;
const PROPS=['barrel_large','barrel_small_stack','keg_decorated','crates_stacked','box_stacked','trunk_large_A','rubble_large','rubble_half','sword_shield','sword_shield_broken','sword_shield_gold','torch_mounted','candle_triple','pillar_decorated','table_long_decorated_C','coin_stack_large'];
if(typeof createImageBitmap==='function')loadProps(PROPS).then(P=>{
  seed=99;
  const out=[],put=(name,a,r,y,turn=0,s=1)=>{const p=at(a,r,y);place(out,P[name],p[0],y,p[2],a+Math.PI+turn,s);};
  const heaps=['barrel_large','crates_stacked','barrel_small_stack','keg_decorated','box_stacked','trunk_large_A','table_long_decorated_C','coin_stack_large'];
  for(let i=0;i<N;i++){
    const w=TAU/N,a=(i+.5)*w;
    put(heaps[(i*3)%heaps.length],a-w*.18,R+3.3+rand0()*.5,2.7,rand0(),.75+rnd()*.25);
    if(i%3)put(heaps[(i*5+2)%heaps.length],a+w*.24,R+3.4+rand0()*.6,2.7,rand0()*2,.55+rnd()*.3);
    if(i%4===1)put('pillar_decorated',i*w,R+4.3,2.7,0,1.15);
    put('torch_mounted',i*w,R+.12,2.35,0,1.25);
    if(i%2){put(['sword_shield','sword_shield_broken','sword_shield_gold'][i%3],a,R+.45,3.0,0,.62);}
    if(i%4===3)put(i%8===3?'rubble_large':'rubble_half',a,R+10,-.3,rand0(),.6);
    if(i%5===2)put('candle_triple',a+w*.3,R+.95,3.72,0,1.3);
    /* things leaning at the foot of the wall, inside the line you can walk to */
    if(i%4===1)put('barrel_large',a-w*.3,R+.05,0,rand0(),.42);
    if(i%8===3)put('sword_shield_broken',a+w*.3,R+.2,.55,rand0(),.7);
  }
  clutter=mesh(out);
},e=>console.warn('arena clutter not loaded',e));

/* ---------- starting rooms ----------
   Low ward fences and a two-leaf gate at each end. When the countdown ends the leaves swing wide,
   then the whole room sinks into the floor, since nothing blocks movement there any more. */
const HW=ROOM.halfWidth+.45,GATE=ROOM.gate+.45,BACK=ROOM.back+.45,TEAM=[[.16,.45,1],[1,.18,.12]];
const rooms=[0,1].map(team=>{
  const s=team?1:-1,walls=[],leaf=[],glyph=[],leafGlow=[],col=TEAM[team],iron=[.24,.19,.21],stoneC=[.66,.52,.44];
  const post=(x,z,h)=>{prism(walls,x,s*z,0,h,.55,.4,6,stoneC);prism(glyph,x,s*z,h+.08,h+.42,0,.3,4,col);prism(glyph,x,s*z,h+.42,h+.85,.3,0,4,col);};
  const fence=(x0,z0,x1,z1)=>{
    const len=Math.hypot(x1-x0,z1-z0),n=Math.round(len/1.1);
    for(let i=0;i<=n;i++){const x=x0+(x1-x0)*i/n,z=z0+(z1-z0)*i/n;prism(walls,x,s*z,0,1.75,.13,.09,4,iron);prism(walls,x,s*z,1.75,2.1,.16,0,4,[.62,.48,.24]);}
    const w=Math.abs(x1-x0)||.14,d=Math.abs(z1-z0)||.14,cx=(x0+x1)/2,cz=s*(z0+z1)/2;
    box(walls,cx,.28,cz,w+.2,.56,d+.2,stoneC);box(walls,cx,1.55,cz,w,.14,d,iron);box(glyph,cx,.62,cz,w,.07,d,col);
  };
  for(const x of[-HW,HW]){fence(x,GATE,x,BACK);post(x,GATE,2.7);post(x,BACK,2.3);}
  fence(-HW,BACK,HW,BACK);
  /* one gate leaf, hinged at x=0 and reaching to +HW */
  for(let i=0;i<=9;i++){const x=.2+i*(HW-.5)/9;prism(leaf,x,0,0,2.25+(i%2)*.2,.11,.08,4,iron);prism(leaf,x,0,2.25+(i%2)*.2,2.65+(i%2)*.2,.15,0,4,[.62,.48,.24]);}
  for(const y of[.35,1.25,2])box(leaf,HW/2,y,0,HW-.1,.16,.16,iron);
  for(const y of[.8,1.65])box(leafGlow,HW/2,y,0,HW-.3,.06,.06,col);
  return{s,col,walls:mesh(walls),leaf:mesh(leaf),leafGlow:mesh(leafGlow),glyph:mesh(glyph)};
});
const roomM=new Float32Array(16),leafM=new Float32Array(16);
let openness=0;
const ease=k=>{k=Math.max(0,Math.min(1,k));return k*k*(3-2*k);};
/* `open` counts seconds since the gates opened; 0 while shut */
function drawRooms(open){
  openness=open;
  const swing=ease(open/.7)*1.75,sink=ease((open-1)/.9)*3.8;
  if(sink>=3.75)return;
  for(const r of rooms){
    gl.uniform1f(U.surf,4);setModel(roomM,0,-sink,0);draw(r.walls,roomM);draw(r.glyph,roomM,.9);
    for(const side of[-1,1]){
      /* hinge at the post; the leaf points to the middle and swings out into the arena */
      setModel(leafM,side*HW,-sink,r.s*GATE,(side<0?0:Math.PI)-swing*side*r.s);
      draw(r.leaf,leafM);draw(r.leafGlow,leafM,.9);
    }
  }
}
/* the shimmering ward on the gate, and the mark left where the room stood */
function roomFx(time){
  const veil=1-ease(openness/.35);
  for(const r of rooms){
    const z=r.s*GATE;
    if(veil>0){
      for(let i=-2;i<=2;i++){bill(GLOW,i*2.4,1.3,z,1.5,r.col,veil*(.22+.08*Math.sin(time*4+i*1.7)));
        flat(GLOW,i*2.4,.06,z,1.7,r.col,veil*.55);}
      line(STREAK,-HW,2.85,z,HW,2.85,z,.12,r.col,veil*.9);
    }
    const flare=openness>0?Math.max(0,1-openness/.9):0;
    if(flare)for(let i=-3;i<=3;i++)line(STREAK,i*1.8,0,z,i*1.8,2+flare*3,z,.5*flare,r.col,flare);
    for(const x of[-HW,HW]){line(STREAK,x,.07,z,x,.07,r.s*BACK,.1,r.col,.6);}
    line(STREAK,-HW,.07,z,HW,.07,z,.1,r.col,.6);
  }
}

/* ---------- what stands on each map's floor ---------- */
/* a great weathered column of collision radius r: stepped plinth, stacked drums, carved bands, broken crown */
function column(trim,stone,lit,x,z,r,top,glow){
  const rot=Math.PI/8,big=r>4,n=big?20:8,k=top/8.4,step=Math.PI*2/n;
  prism(trim,x,z,0,.4,r+.5,r+.38,n,shade([.55,.4,.38],.15),rot);
  prism(trim,x,z,.4,.95,r+.22,r+.02,n,shade([.74,.58,.45],.12),rot);
  /* drums, no two quite alike */
  let y=.95;
  for(let i=0;y<6.7*k;i++){
    const h=Math.min(1.15,6.9*k-y),d=r-.26-i*.035;
    prism(stone,x,z,y,y+h-.05,d+rnd()*.07,d-.03,n,shade([.72,.55,.44],.18),rot+rand0()*.07);
    prism(trim,x,z,y+h-.05,y+h,d-.1,d-.1,n,[.3,.2,.24],rot);
    y+=h;
  }
  for(const h of[1.3,4.2*k]){
    prism(trim,x,z,h,h+.34,r-.1,r-.12,n,[.3,.2,.2],rot);
    prism(trim,x,z,h+.34,h+.42,r-.06,r-.06,n,[.82,.58,.22],rot);
    prism(trim,x,z,h-.08,h,r-.06,r-.06,n,[.82,.58,.22],rot);
    for(let i=0;i<n;i++){const a=rot+(i+.5)*step,d=(r-.1)*Math.cos(step/2)+.02;
      prism(lit,x+Math.sin(a)*d,z+Math.cos(a)*d,h+.05,h+.29,.11,.11,4,glow,a);}
  }
  /* carved ribs up each corner */
  for(let i=0;i<n;i+=big?2:1){const a=rot+i*step,d=r-.22;prism(trim,x+Math.sin(a)*d,z+Math.cos(a)*d,.95,6.9*k,.26,.2,4,shade([.6,.44,.4],.15),a);}
  prism(trim,x,z,6.9*k,7.4*k,r-.45,r+.12,n,shade([.76,.6,.46],.12),rot);
  prism(trim,x,z,7.4*k,7.9*k,r+.12,r-.05,n,shade([.6,.45,.4],.12),rot);
  const teeth=big?20:8;
  for(let i=0;i<teeth;i++){
    const a=rot+i/teeth*TAU,d=r-.34,h=.45+rnd()*.85;
    if(i%5!==3)prism(trim,x+Math.sin(a)*d,z+Math.cos(a)*d,7.9*k,7.9*k+h,.46,.34,4,shade([.7,.53,.43],.3),a+rand0()*.4);
    else boulder(trim,x+Math.sin(a)*d,7.85*k,z+Math.cos(a)*d,.4,shade([.64,.48,.4],.3));
    /* a skull-pale boss under the capital, and fallen stone about the foot */
    const b=a+TAU/teeth/2;
    box(lit,x+Math.sin(b)*(r-.3),6.45*k,z+Math.cos(b)*(r-.3),.16,.34,.16,glow);
    for(let q=0;q<2;q++)if(rnd()<.7){const c=a+rand0(),e=r+.45+rnd()*.35;boulder(trim,x+Math.sin(c)*e,0,z+Math.cos(c)*e,.12+rnd()*.2,shade([.66,.5,.42],.35));}
  }
  /* a fire bowl set on the broken top */
  prism(trim,x,z,7.9*k,8.2*k,r*.5,r*.62,n,[.24,.17,.19],rot);
  prism(lit,x,z,8.2*k,8.24*k,r*.5,r*.5,n,[glow[0]*.7,glow[1]*.5,glow[2]*.5],rot);
}
/* a short iron-shod pier holding up the bridge */
function pier(trim,stone,x,z,r,top){
  prism(trim,x,z,0,.35,r+.3,r+.2,8,[.3,.26,.28]);
  prism(stone,x,z,.35,top-.35,r,r*.85,8,[.46,.42,.42]);
  prism(trim,x,z,top-.35,top,r,r+.35,8,[.34,.3,.34]);
}
const BLUE=[.3,.75,1],EMBER=[.95,.42,.12],MOSS=[.45,.95,.4];
function deckGeo(trim,stone,lit,d){
  const w=d.x1-d.x0,l=d.z1-d.z0,x=(d.x0+d.x1)/2,z=(d.z0+d.z1)/2;
  box(trim,x,d.h-.3,z,w,.6,l,[.37,.33,.36]);
  for(let i=0;i<9;i++)box(trim,d.x0+(i+.5)*w/9,d.h+.015,z,w/9-.16,.03,l-.7,shade([.45,.38,.34],.2));
  for(const s of[-1,1]){
    box(stone,x,d.h+.17,z+s*(l/2-.15),w,.34,.3,[.5,.44,.42]);
    box(lit,x,d.h-.32,z+s*(l/2+.02),w,.09,.05,BLUE);
    for(let i=0;i<=4;i++){const px=d.x0+i*w/4;box(trim,px,d.h+.42,z+s*(l/2-.15),.44,.84,.44,[.3,.26,.3]);box(lit,px,d.h+.92,z+s*(l/2-.15),.2,.16,.2,BLUE);}
  }
}
function rampGeo(trim,stone,lit,r){
  const P=(x,z,y=slope(r,x))=>[x,y,z],steps=10;
  quad(trim,P(r.foot,r.z0),P(r.head,r.z0),P(r.head,r.z1),P(r.foot,r.z1),[.42,.36,.34]);
  for(const[z,s]of[[r.z0,1],[r.z1,-1]]){
    tri(stone,P(r.foot,z,0),P(r.head,z,0),P(r.head,z),[.48,.42,.41]);
    quad(stone,P(r.foot,z),P(r.head,z),P(r.head,z,r.h+.34),P(r.foot,z,.34),[.5,.44,.42]);
    quad(stone,P(r.foot,z+s*.3,.34),P(r.head,z+s*.3,r.h+.34),P(r.head,z,r.h+.34),P(r.foot,z,.34),[.55,.48,.45]);
    quad(lit,P(r.foot,z-s*.03,.1),P(r.head,z-s*.03,r.h-.28),P(r.head,z-s*.03,r.h-.2),P(r.foot,z-s*.03,.18),BLUE);
  }
  /* worn treads */
  for(let i=1;i<steps;i++){const x=r.foot+(r.head-r.foot)*i/steps,y=slope(r,x);box(trim,x,y,(r.z0+r.z1)/2,.18,.07,r.z1-r.z0-.8,[.27,.23,.26]);}
}
/* A map is stone that is always solid, plus big pieces that turn see-through when they hide you. */
const built=new Map();
function stonework(map){
  let w=built.get(map.id);
  if(w)return w;
  const solid={trim:[],stone:[],lit:[]},ghosts=[];
  const ghost=(hides,build)=>{const g={trim:[],stone:[],lit:[]};build(g.trim,g.stone,g.lit);ghosts.push({hides,trim:mesh(g.trim),stone:mesh(g.stone),lit:mesh(g.lit)});};
  for(const p of map.pillars){
    const inWay=(e,t)=>throughStone({...p,r:p.r+.4},...e,...t);
    if(p.r>5)ghost(inWay,(trim,stone,lit)=>{
      column(trim,stone,lit,p.x,p.z,p.r,p.top,MOSS);
      /* the cairn itself: stacked standing stones and a green watch-fire */
      for(let i=0;i<7;i++){const a=i/7*TAU;prism(trim,p.x+Math.sin(a)*4.6,p.z+Math.cos(a)*4.6,p.top-.6,p.top+2+(i%3),.9,.3,5,shade([.33,.34,.3],.25),a);}
      prism(stone,p.x,p.z,p.top-.6,p.top+1.4,4,2.6,9,[.4,.4,.35]);
      prism(lit,p.x,p.z,p.top+1.8,p.top+2.9,0,.9,4,MOSS);prism(lit,p.x,p.z,p.top+2.9,p.top+4.4,.9,0,4,MOSS);
    });
    else if(p.top<6)pier(solid.trim,solid.stone,p.x,p.z,p.r,p.top);
    else ghost(inWay,(trim,stone,lit)=>column(trim,stone,lit,p.x,p.z,p.r,p.top,map.id==='cinderspan'?BLUE:map.id==='cairnwheel'?MOSS:EMBER));
  }
  if(map.decks.length){
    const list=solids(map);
    ghost((e,t)=>hitsBoxes(list,...e,...t),(trim,stone,lit)=>{for(const d of map.decks)deckGeo(trim,stone,lit,d);for(const r of map.ramps)rampGeo(trim,stone,lit,r);});
  }
  w={trim:mesh(solid.trim),stone:mesh(solid.stone),lit:mesh(solid.lit),ghosts};
  built.set(map.id,w);
  return w;
}
function drawStone(g,alpha){
  gl.uniform1f(U.surf,3);draw(g.trim,ID,0,alpha);draw(g.lit,ID,.92,alpha);
  gl.uniform1f(U.surf,2);draw(g.stone,ID,0,alpha);
}

const floorMesh=mesh(floor),groundMesh=mesh(ground),stoneMesh=mesh(stone),rockMesh=mesh(rock),woodMesh=mesh(wood),
  litMesh=mesh(lit),clothMesh=mesh(cloth),decalMesh=mesh(decal);
const ID=model(0,0,0);
const lightMaps=new Map();
const daylight=map=>lightMaps.get(map.id)??lightMaps.set(map.id,lightMap(gl,map,TORCHES)).get(map.id);

/* `keep` lists what must stay visible from `eye`: stone in the way is drawn faint. */
export function drawArena(time,open=10,map=MAPS.emberpit,eye=null,keep=null){
  const w=stonework(map),faint=[];
  setLightMap(daylight(map));
  /* nearest things first and the floor last, so hidden pixels are never shaded */
  gl.uniform1f(U.surf,3);draw(rockMesh,ID);draw(litMesh,ID,.92);
  gl.uniform1f(U.surf,4);draw(woodMesh,ID);draw(decalMesh,ID);if(clutter)draw(clutter,ID);
  drawRooms(open);
  gl.uniform1f(U.surf,2);draw(stoneMesh,ID);
  gl.uniform1f(U.surf,5);draw(clothMesh,ID);
  drawStone(w,1);
  for(const g of w.ghosts)if(eye&&keep&&keep.some(t=>g.hides(eye,t)))faint.push(g);else drawStone(g,1);
  gl.uniform1f(U.surf,1);gl.uniform4f(U.tint,...map.floor);draw(floorMesh,ID);gl.uniform4f(U.tint,0,0,0,0);
  gl.uniform1f(U.surf,3);draw(groundMesh,ID);
  if(faint.length){
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
    for(const g of faint)drawStone(g,.3);
    gl.depthMask(true);gl.disable(gl.BLEND);
  }
  gl.uniform1f(U.surf,0);
}

const FIRE=[1,.42,.08],HOT=[1,.75,.28],SOOT=[.06,.04,.05],POOL=[1,.45,.12],MOTE=[1,.55,.2],CRYS_W=[1,.5,.2],CRYS_C=[.4,.65,1],MIST=[.55,.3,.38],ASH=[.75,.62,.6];
let owed=0,mistOwed=0;
/* sconce glows on the cut-away side would float in mid air */
const eyeSide=(x,z)=>{const d=Math.hypot(cam.x,cam.z);return d>22&&(x*cam.x+z*cam.z)/(d*Math.hypot(x,z))>.45;};
export function arenaFx(time,dt){
  roomFx(time);
  owed+=dt*60;
  const ticks=Math.min(3,owed|0);owed-=owed|0;
  for(let i=0;i<TORCHES.length;i++){
    const x=TORCHES[i][0],z=TORCHES[i][1],f=Math.sin(time*13+i*2)*.5+Math.sin(time*7.3+i)*.5;
    bill(GLOW,x,4.9,z,2.9+f*.25,POOL,.5);
    bill(GLOW,x,4.6,z,1.1,HOT,.9);
    for(let k=0;k<ticks;k++){
      spawn(GLOW,x+rand(-.65,.65),4.3,z+rand(-.65,.65),rand(-.3,.3),rand(1.6,3.4),rand(-.3,.3),rand(.3,.65),rand(.5,.8),.08,Math.random()<.4?HOT:FIRE,.85);
      if(Math.random()<.07)spawn(DOT,x,4.6,z,rand(-1,1),rand(2,4),rand(-1,1),rand(1,2),.08,.03,HOT,1,-.4,.3);
      if(Math.random()<.04)spawn(SMOKE+SOLID,x,5.5,z,rand(-.2,.4),1.2,rand(-.2,.2),2.4,.4,1.6,SOOT,.35);
    }
  }
  /* small flames along the wall sconces */
  for(let i=0;i<32;i++){
    const a=i/32*TAU,x=Math.sin(a)*(R-.55),z=Math.cos(a)*(R-.55);
    if(eyeSide(x,z))continue;
    bill(GLOW,x,3.55,z,.75+Math.sin(time*11+i*3)*.08,POOL,.6);bill(DOT,x,3.45,z,.2,HOT,1,0,1.6);
  }
  /* embers rising and ash drifting over the pit */
  if(ticks&&Math.random()<.6){const a=rand(TAU),r=Math.sqrt(Math.random())*27;
    spawn(DOT,Math.sin(a)*r,rand(.1,1.5),Math.cos(a)*r,rand(-.3,.5),rand(.2,.9),rand(-.3,.3),rand(3,6),.06,.02,MOTE,.85);}
  if(ticks&&Math.random()<.25){const a=rand(TAU),r=Math.sqrt(Math.random())*30;
    spawn(DOT+SOLID,Math.sin(a)*r,rand(6,11),Math.cos(a)*r,rand(.2,.8),rand(-.7,-.3),rand(-.3,.3),rand(5,8),.05,.04,ASH,.5);}
  if((mistOwed+=dt)>.3){mistOwed=0;const a=rand(TAU),r=rand(18,27);
    spawn(SMOKE+SOLID,Math.sin(a)*r,.4,Math.cos(a)*r,rand(-.3,.3),0,rand(-.3,.3),7,1.8,3.2,MIST,.1);
    const b=rand(TAU),q=rand(36,48);
    spawn(SMOKE+SOLID,Math.sin(b)*q,rand(-2,1),Math.cos(b)*q,rand(-.4,.4),.1,rand(-.4,.4),9,4,7,MIST,.14);}
}
