// Jointed character models and their animation.
import { prism, box, part, draw, model, mul } from './gl.js';
/* ---------- jointed characters: each part is built around its joint ---------- */
function rig(c){
  const robe=c.robe, sh=robe?.62:.82;
  const torso=part(t=>{
    if(robe){prism(t,0,0,0,1.5,.85,.42,10,c.main);prism(t,0,0,0,.18,.89,.86,10,c.trim);box(t,0,.8,.62,.22,1.3,.08,c.trim);}
    prism(t,0,0,1.35,2.25,.42,robe?.55:.72,8,c.main);box(t,0,1.42,0,.95,.2,.64,c.trim);box(t,0,1.42,.34,.22,.22,.1,c.accent);
    for(const s of[-1,1]){const w=robe?.45:.68;prism(t,s*sh,0,2.05,2.5,w*.75,w*.3,6,c.trim);prism(t,s*(sh+.1),0,2.3,2.85,.13,0,4,c.accent);}
    prism(t,0,0,2.25,2.85,.3,.27,8,c.skin);
    for(const s of[-1,1])box(t,s*.11,2.62,.27,.08,.07,.06,robe?c.accent:[1,.3,.15]);
    if(robe){prism(t,0,0,2.72,2.84,.66,.62,12,c.main);prism(t,0,-.08,2.84,3.8,.38,0,8,c.main);box(t,0,2.88,0,.7,.1,.7,c.accent);prism(t,0,.22,2.2,2.5,.12,.2,6,[.85,.87,.9]);}
    else{prism(t,0,0,2.68,3.1,.36,.2,8,c.dark);for(const s of[-1,1])prism(t,s*.34,0,2.9,3.45,.11,0,4,[.9,.85,.7]);box(t,0,1.55,-.52,1,1.6,.08,[.45,.07,.08]);}
  });
  const leg=part(t=>{box(t,0,-.55,0,.34,1.1,.38,c.dark);box(t,0,-1,.1,.42,.3,.62,c.trim);});
  const arm=part(t=>{box(t,0,-.3,0,.28,.65,.3,c.main);box(t,0,-.78,.04,.25,.45,.27,c.trim);box(t,0,-1.08,.06,.24,.24,.26,c.skin);});
  const weapon=part(t=>{
    if(robe){box(t,0,0,0,.11,2.9,.11,[.38,.24,.14]);prism(t,0,0,1.45,1.8,0,.24,4,c.accent);prism(t,0,0,1.8,2.25,.24,0,4,c.accent);}
    else{box(t,0,0,0,.13,.13,.6,[.3,.2,.12]);box(t,0,0,1.35,.2,.09,2,c.accent);box(t,0,0,.36,.66,.14,.16,c.trim);prism(t,0,2.35,-.04,.04,.1,.1,4,c.accent);}
  });
  return{robe,torso,leg,arm,weapon,sh};
}
const rigs={
  rimecaller:rig({robe:true,main:[.14,.3,.68],trim:[.62,.72,.86],accent:[.45,.9,1],skin:[.85,.66,.52],dark:[.1,.14,.3]}),
  ironsworn:rig({robe:false,main:[.55,.13,.1],trim:[.62,.56,.46],accent:[.82,.86,.9],skin:[.62,.46,.34],dark:[.2,.18,.18]}),
};

// pose: walk phase/amount, casting 0..1, swing 0..1 (1 = just started), dead 0..1
export function drawCharacter(cls,x,y,z,yaw,pose,alpha=1){
  const r=rigs[cls], s=cls==='ironsworn'?1.08:1;
  const base=model(x,y+(pose.dead?.3*pose.dead:0),z,yaw,s,s,s,-1.45*(pose.dead||0));
  const at=(px,py,pz,rx)=>mul(base,model(px,py,pz,0,1,1,1,rx));
  const swing=Math.sin(pose.walk)*pose.speed, lean=pose.speed*.08+(pose.swing>0?Math.sin(pose.swing*3.14)*.2:0);
  draw(r.torso,at(0,Math.abs(Math.cos(pose.walk))*.08*pose.speed,0,pose.dead?0:lean),0,alpha);
  if(!r.robe){draw(r.leg,at(-.3,1.15,0,swing*.85),0,alpha);draw(r.leg,at(.3,1.15,0,-swing*.85),0,alpha);}
  else{draw(r.leg,at(-.25,1,0,swing*.7),0,alpha);draw(r.leg,at(.25,1,0,-swing*.7),0,alpha);}
  let la=swing*.7, ra=-swing*.5;
  if(pose.cast){la=-1.7+Math.sin(pose.t*14)*.12;ra=-1.4-Math.sin(pose.t*14)*.12;}
  if(pose.air){la=-.6;ra=-.6;}
  if(pose.swing>0){const k=1-pose.swing;ra=k<.3?-2.7*(k/.3):-2.7+3.2*((k-.3)/.7);}
  const sx=r.sh+.08;
  draw(r.arm,at(-sx,2.1,0,la),0,alpha);
  const right=at(sx,2.1,0,ra);
  draw(r.arm,right,0,alpha);
  draw(r.weapon,mul(right,model(.05,-1.08,.12,0,1,1,1,r.robe?-ra*.8:.35)),0,alpha);
}
