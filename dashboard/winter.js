'use strict';
// Everything drawn here is atmospheric artwork. Snow is never a forecast variable.
const winter = (() => {
  const body=document.body, ice=document.querySelector('#ice'), snow=document.querySelector('#dust');
  const sky=document.querySelector('.sky'), toggle=document.querySelector('#motion');
  const flakes=snow.getContext('2d'), glass=ice.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
  let W,H,scale,grain=[],pointer={x:0,y:0},last=0,raf=0,still=false,freeze=.8;
  let speed=0,seed=311;
  function random(){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/4294967296;
  }
  try{still=localStorage.getItem('paala-still')==='1'}catch{}
  function feather(c,x,y,angle,length,width,depth){
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const ex=x+length*cos,ey=y+length*sin;
    c.beginPath();c.moveTo(x,y);c.lineTo(ex,ey);
    c.strokeStyle='rgba(174,223,255,'+(.24+random()*.34)+')';
    c.lineWidth=width;c.stroke();
    c.beginPath();c.moveTo(x,y);
    c.lineTo(x+length*.38*cos-width*sin*1.8,y+length*.38*sin+width*cos*1.8);
    c.lineTo(ex,ey);c.closePath();
    c.fillStyle='rgba(231,253,255,'+(.1+random()*.34)+')';c.fill();
    if(depth<=0||length<7)return;
    let count=depth===3?15:depth===2?9:5;
    const fork=.76+random()*.32;
    for(let i=1;i<count;i++){
      const t=(i+random()*.45)/count;
      for(let s of [-1,1]){
        if(random()<.12)continue;
        const size=length*(.16+random()*.26)*(1.25-t);
        feather(c,x+t*length*cos,y+t*length*sin,angle+s*fork,size,width*.59,depth-1);
      }
    }
  }
  function frost(){
    seed=13759;
    const size=Math.min(W,H*1.35),radius=Math.min(235,size*.19);
    glass.clearRect(0,0,W,H);
    glass.lineCap='round';
    for(let [x,y,sx,sy] of [[0,0,1,1],[W,0,-1,1],[0,H,1,-1],[W,H,-1,-1]]){
      glass.save();glass.translate(x,y);glass.scale(sx,sy);
      const wash=glass.createRadialGradient(0,0,0,0,0,radius);
      wash.addColorStop(0,'#d7faffcc');wash.addColorStop(.32,'#b2edff49');wash.addColorStop(1,'#87caff00');
      glass.fillStyle=wash;glass.fillRect(0,0,radius,radius);
      for(let i=0;i<10;i++){
        const a=i/10*1.56+random()*.14;
        const len=radius*(.54+random()*.62)*(y===0?.75:1);
        feather(glass,-6,-6,a,len,1.05+random(),i%3?2:3);
      }
      glass.restore()
    }
    for(let side of [0,1,2,3]){
      const vertical=side<2,span=vertical?H:W;
      glass.save();
      if(side===1){glass.translate(W,0);glass.scale(-1,1)}
      if(side===2){glass.rotate(Math.PI/2);glass.scale(1,-1)}
      if(side===3){glass.translate(0,H);glass.rotate(-Math.PI/2)}
      for(let k=0;k<span;k+=5+random()*10){
        const v=k/span;
        const envelope=.13+.6*Math.pow(Math.abs(v*2-1),3)+.14*Math.sin(v*19+side)**4;
        const length=radius*envelope*(.25+random()*.85);
        feather(glass,-2,k,(random()-.5)*1.7,length,.55+random()*.45,2);
      }
      for(let k=0;k<span*1.9;k++){
        const r=random()*1.8;
        glass.fillStyle='rgba(218,249,255,'+(random()*.62)+')';
        glass.fillRect(Math.pow(random(),4)*radius*.34,random()*span,r,r*.7)
      }
      glass.restore()
    }
  }
  // Pre-render each six-armed crystal once. Depth controls focus, descent and sway.
  function sprite(kind){
    const c=document.createElement('canvas');c.width=c.height=80;
    const g=c.getContext('2d');g.translate(40,40);
    const glow=g.createRadialGradient(0,0,0,0,0,38);
    glow.addColorStop(0,'rgba(241,253,255,'+(kind===1?.92:.56)+')');
    glow.addColorStop(.4,'rgba(203,238,255,'+(kind===1?.6:.18)+')');
    glow.addColorStop(1,'#dbfbff00');g.fillStyle=glow;g.fillRect(-40,-40,80,80);
    if(kind===1)return c;
    g.lineWidth=kind===2?2.3:3.2;g.lineCap='round';g.strokeStyle='#efffff';
    for(let j=0;j<6;j++){
      g.rotate(Math.PI/3);g.beginPath();g.moveTo(0,0);g.lineTo(0,34);
      for(let y of [11,20,27]){
        const h=y===11?9:6;
        g.moveTo(-h,y+h*.78);g.lineTo(0,y);g.lineTo(h,y+h*.78)
      }
      if(kind===2){g.moveTo(0,10);g.lineTo(6,11);g.lineTo(8,5)}
      g.stroke()
    }
    return c
  }
  const sprites=[sprite(0),sprite(1),sprite(2)];
  function resize(){
    W=innerWidth;H=innerHeight;scale=Math.min(devicePixelRatio||1,1.6);
    for(let ctx of [glass,flakes]){
      ctx.canvas.width=Math.round(W*scale);ctx.canvas.height=Math.round(H*scale);
      ctx.setTransform(scale,0,0,scale,0,0)
    }
    frost();
    grain=Array.from({length:Math.min(480,Math.floor(W*H/3400)+55)},(_,i)=>{
      const z=random()**1.55;
      return {x:random()*W,y:random()*H,z,r:random()*6.28,spin:random()-.5,
        kind:i%17===0?(i%2?0:2):1,size:i%17===0?8+z*15:1.6+z*z*8}
    });
    paint(0,0)
  }
  function paint(t,dt){
    flakes.clearRect(0,0,W,H);
    for(const g of grain){
      const z=g.z;
      g.x+=dt*((7+speed*4+13*Math.sin(t*.0006+g.r))*(.3+z)-pointer.x*z*15);
      g.y+=dt*(9+z*z*52);g.r+=dt*g.spin;
      if(g.y>H+12){g.y=-12;g.x=random()*W}
      if(g.x>W+12)g.x=-12;
      if(g.x< -12)g.x=W+12;
      const x=g.x+z*pointer.x*19,y=g.y+z*pointer.y*12;
      const fade=x<W*.36&&y>H*.13&&y<H*.72?.38:1;
      flakes.globalAlpha=fade*(.35+.52*z)*(.82+.18*Math.sin(g.r+t*.001));
      if(g.kind===1&&g.size<4){
        flakes.fillStyle='#e2faff';flakes.beginPath();flakes.arc(x,y,g.size*.36,0,2*Math.PI);flakes.fill()
      }else{
        flakes.setTransform(scale,0,0,scale,x*scale,y*scale);
        if(g.kind!==1)flakes.rotate(g.r);
        flakes.drawImage(sprites[g.kind],-g.size/2,-g.size/2,g.size,g.size);
        flakes.setTransform(scale,0,0,scale,0,0)
      }
    }
    flakes.globalAlpha=1
  }
  function frame(t){
    if(t-last>=33){paint(t,Math.min((t-last)*.001,.08));last=t}
    raf=requestAnimationFrame(frame)
  }
  function sync(){
    cancelAnimationFrame(raf);
    const paused=reduced.matches||still;
    body.classList.toggle('still',paused);
    toggle.setAttribute('aria-pressed',String(!paused));
    toggle.title=paused?'Enable decorative snowfall':'Pause decorative snowfall';
    toggle.setAttribute('aria-label',toggle.title);
    toggle.disabled=reduced.matches;
    if(reduced.matches)toggle.title='Motion reduced in your system settings';
    if(!paused&&!document.hidden&&!document.querySelector('dialog[open]'))raf=requestAnimationFrame(frame);
    if(paused){sky.style.translate='0 0';flakes.clearRect(0,0,W,H);ice.classList.remove('thaw')}
  }
  function climate(value,phase,wind){
    freeze=clamp((1-value)/4);
    speed=clamp(wind,0,6);
    const warm=phase==null?0:Math.pow(Math.abs(2*phase-1),4);
    body.style.setProperty('--frost',(.16+freeze*.76).toFixed(2));
    body.style.setProperty('--blue',(.05+freeze*.21).toFixed(2));
    body.style.setProperty('--dusk',warm.toFixed(2));
    body.style.setProperty('--night',phase==null?0:(1-warm)*.28);
    body.classList.toggle('freezing',value<=0)
  }
  let timer;
  window.addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(()=>{resize();sync()},150)});
  window.addEventListener('pointermove',e=>{
    if(still||reduced.matches||e.pointerType!=='mouse')return;
    pointer.x=.5-e.clientX/W;pointer.y=.5-e.clientY/H;
    sky.style.translate=pointer.x*12+'px '+pointer.y*9+'px'
    // A small clear patch in the frost follows the pointer at the glass edge.
    const dist=Math.min(e.clientX,e.clientY,W-e.clientX,H-e.clientY);
    if(dist<135){
      ice.style.setProperty('--clear-x',e.clientX+'px');
      ice.style.setProperty('--clear-y',e.clientY+'px');
      ice.classList.add('thaw')
    }else ice.classList.remove('thaw')
  },{passive:true});
  document.addEventListener('pointerleave',()=>ice.classList.remove('thaw'));
  toggle.onclick=()=>{
    still=!still;
    try{localStorage.setItem('paala-still',still?'1':'0')}catch{}
    sync()
  };
  document.addEventListener('visibilitychange',sync);
  new MutationObserver(sync).observe(document.querySelector('dialog'),{attributes:true,attributeFilter:['open']});
  reduced.addEventListener('change',sync);
  resize();sync();
  return {climate}
})();
