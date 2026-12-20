'use strict';
// The light follows the forecast hour. Both backdrops are illustrations of the region.
const winter=(()=>{
  const body=document.body, motion=document.getElementById('motion');
  const setting=document.getElementById('scene');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const clamp=x=>Math.max(0,Math.min(1,x));
  let still=false,moon=false;
  try{
    still=localStorage.getItem('paala-still')==='1';
    moon=localStorage.getItem('paala-moon')==='1';
  }catch{}
  function sync(){
    const paused=still||reduced.matches;
    body.classList.toggle('still',paused);
    body.classList.toggle('moonlight',moon);
    motion.title=reduced.matches?'Reduced motion is enabled on this device':paused?'Enable motion':'Pause motion';
    motion.setAttribute('aria-label',motion.title);
    motion.setAttribute('aria-pressed',String(!paused));
    motion.disabled=reduced.matches;
    setting.title=moon?'Show lake at dusk':'Show original moonlit valley';
    setting.setAttribute('aria-label',setting.title);
    setting.setAttribute('aria-pressed',String(moon));
    if(paused){body.style.setProperty('--pan-x','0px');body.style.setProperty('--pan-y','0px')}
  }
  motion.onclick=()=>{
    still=!still;
    try{localStorage.setItem('paala-still',still?'1':'0')}catch{}
    sync()
  };
  setting.onclick=()=>{
    moon=!moon;
    try{localStorage.setItem('paala-moon',moon?'1':'0')}catch{}
    sync()
  };
  function climate(value,phase,wind){
    const night=phase==null?0:Math.sin(phase*Math.PI);
    const cold=clamp((4-value)/9);
    const dawn=phase==null?0:clamp((phase-.76)/.24);
    body.style.setProperty('--night',night.toFixed(3));
    body.style.setProperty('--dawn',dawn.toFixed(3));
    body.style.setProperty('--chill',(cold*.15).toFixed(3));
    body.style.setProperty('--mist',(.04+cold*.15*clamp(1-wind/5)).toFixed(3))
  }
  window.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse'||body.classList.contains('still')||body.dataset.page!=='field')return;
    body.style.setProperty('--pan-x',(0.5-e.clientX/innerWidth)*9+'px');
    body.style.setProperty('--pan-y',(0.5-e.clientY/innerHeight)*5+'px')
  },{passive:true});
  reduced.addEventListener('change',sync);
  sync();
  return {climate}
})();
