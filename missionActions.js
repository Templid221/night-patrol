// Role-independent action poses layered over the normal skeletal walk cycle.
// All rotations use the existing A-pose rigs, so the character remains movable.
export function poseMissionAction(action,{blend=1,joker,batRig,jokerRig,fallback,visual,grounded,speed}){
  if(!action||!grounded)return false;
  const j=joker?jokerRig?.bones:null;
  const b=!joker?batRig:null;
  if(joker&&!j)return false;
  const right=j?j.rightArm:b?b.uaP:fallback.rightArm.shoulder;
  const left=j?j.leftArm:b?b.uaN:fallback.leftArm.shoulder;
  const rightElbow=j?j.rightElbow:b?b.faP:fallback.rightArm.elbow;
  const leftElbow=j?j.leftElbow:b?b.faN:fallback.leftArm.elbow;
  const head=j?j.head:b?b.head:fallback.head;
  const chest=j?j.chest:b?b.chest:null;
  const limbs=j?[j.rightThigh,j.leftThigh,j.rightShin,j.leftShin]:b?[b.thP,b.thN,b.shP,b.shN]:[fallback.rightLeg.hip,fallback.leftLeg.hip,fallback.rightLeg.knee,fallback.leftLeg.knee];
  const {kind,progress=0,age=0,heavy=false}=action;
  const smooth=THREE.MathUtils.smoothstep, phase=Math.min(1,Math.max(0,progress));
  const ease=(bone,axis,target,weight)=>{bone.rotation[axis]=THREE.MathUtils.lerp(bone.rotation[axis],target,weight);};
  const base=b ? .66 : j ? .17 : 0;
  let rx=-.7,lx=-.7,re=-.68,le=-.68,ad=base+.14,crouch=0,look=.24,weight=.85;
  const pulse=Math.sin(age*10), reach=Math.sin(Math.PI*phase);
  switch(kind){
    case 'placeCone':
    case 'liftCone':
      crouch=reach;look=.48*reach;rx=-.5+.46*reach;re=-.42+.35*reach;
      lx=-.48-.62*reach;le=-.25;ad=base+.06;weight=1;break;
    case 'halt':
      rx=-2.62;re=-.45;lx=-1.28;le=-.16;ad=base-.18;look=0;break;
    case 'wave':
      rx=-1.5+.48*Math.sin(age*5);re=-.55-.38*Math.cos(age*5);
      lx=-1.24;le=-.12;ad=base-.38-.28*Math.sin(age*5);look=0;break;
    case 'arrest':rx=-.92+Math.sin(age*15)*.12;lx=-.86;re=-.8;le=-.75;crouch=.7;look=.38;break;
    case 'rescue':rx=-.93;lx=-1.05+pulse*.10;re=-.56;le=-.75;crouch=.58*(1-phase);look=.28;break;
    case 'pickup':rx=-.48-.62*phase;lx=heavy?rx:-.42;re=-.12-.65*phase;le=heavy?re:-.25;crouch=.85*reach;look=.38;break;
    case 'carry':rx=heavy?-.73:-.15;lx=heavy?-.73:0;re=heavy?-.93:-.25;le=heavy?-.93:-.16;ad=base+.1;look=0;weight=.95;break;
    case 'drop':rx=-.75+.43*phase;lx=heavy?rx:-.25;re=-.7+.5*phase;le=heavy?re:-.2;crouch=.6*reach;look=.34;break;
    case 'valve':rx=-1.02+pulse*.18;lx=-1.02-pulse*.18;re=-.8;le=-.8;look=.12;break;
    case 'plant':rx=-.77;lx=-.61;re=-.32;le=-.46;crouch=.72;look=.42;break;
    case 'switch':rx=-1.17+.12*pulse;lx=-.38;re=-.33;le=-.43;look=.10;break;
    case 'inspect':rx=-.82;lx=-.56;re=-.66;le=-.53;look=.35;crouch=.25;break;
    case 'escort':rx=-.75-Math.sin(age*3.2)*.24;lx=0;re=-1.05;le=-.15;look=.08;weight=.65;break;
    case 'celebrate':rx=joker?-2.05:-1.25;lx=joker?-1.76:-.40;re=-.85;le=-.85;ad=base-.18;look=-.12;weight=Math.min(1,reach*1.8);break;
    default:return false;
  }
  // While walking, preserve the locomotion legs and keep the held prop stable.
  if(speed>1.2)crouch=0;
  weight*=blend;
  ease(right,'x',rx,weight);ease(right,'z',-ad,weight);ease(right,'y',-.12,weight);ease(rightElbow,'x',re,weight);
  if(kind!=='carry'||heavy){ease(left,'x',lx,weight);ease(left,'z',ad,weight);ease(left,'y',.12,weight);ease(leftElbow,'x',le,weight);}
  if(kind==='wave')ease(right,'y',action.side*(.45+.48*Math.sin(age*5)),weight);
  if(head)ease(head,'x',look,weight);
  if(chest)ease(chest,'x',crouch*.32+.04,weight);
  if(crouch>0){
    limbs.slice(0,2).forEach(limb=>ease(limb,'x',-.65*crouch,weight));
    limbs.slice(2).forEach(limb=>ease(limb,'x',1.23*crouch,weight));
    // Lower the pelvis enough for the knees and hands to meet the target.
    if(j||b)visual.position.y-=.40*crouch*blend;
  }
  return true;
}
