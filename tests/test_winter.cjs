// Exercise the actual UI functions against a small DOM and canvas test double.
// These are logic checks only. No network, credentials or external packages.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function setup(width,height,reduce=false){
  const elements=new Map(),timers=new Map(),frames=new Map();
  let tick=0;
  const ctx=new Proxy({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createRadialGradient:()=>({addColorStop(){}}),createLinearGradient:()=>({addColorStop(){}})},
    {get(target,key){return target[key]??(()=>{})}});
  function element(id){
    if(id==='dialog[open]')return null;
    if(elements.has(id))return elements.get(id);
    const classes=new Set(),listeners={};
    const e={id,style:{setProperty(k,v){this[k]=v}},dataset:{},innerHTML:'',textContent:'',attributes:{},
      classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),
        toggle:(x,on)=>on?classes.add(x):classes.delete(x)},
      clientWidth:Math.floor(width*.56),clientHeight:Math.floor(height*.42),
      getContext:()=>Object.create(ctx,{canvas:{value:e}}),
      setAttribute(k,v){this.attributes[k]=v},removeAttribute(k){delete this.attributes[k]},
      querySelector:k=>element(id+' '+k),focus(){},replaceChildren(){},setPointerCapture(){},
      addEventListener(k,fn){listeners[k]=fn},removeEventListener(k){delete listeners[k]},
      showModal(){this.open=true},close(){this.open=false;listeners.close?.();this.onclose?.()},
    };
    elements.set(id,e);return e;
  }
  const context={
    document:{...element('document'),body:element('body'),documentElement:element('html'),querySelector:element,getElementById:k=>element('#'+k),querySelectorAll:()=>[],createElement:()=>element('offscreen'+(++tick))},
    innerWidth:width,innerHeight:height,devicePixelRatio:2,
    location:{hash:'#field'},scrollTo(){},localStorage:{getItem(){},setItem(){}},
    ResizeObserver:class{observe(){}disconnect(){}},MutationObserver:class{observe(){}},
    addEventListener(){},matchMedia:()=>({matches:reduce,addEventListener(){}}),
    requestAnimationFrame(fn){frames.set(++tick,fn);return tick},cancelAnimationFrame(id){frames.delete(id)},
    setTimeout(fn){timers.set(++tick,fn);return tick},clearTimeout(id){timers.delete(id)},
    setInterval(fn){timers.set(++tick,fn);return tick},clearInterval(id){timers.delete(id)},
    performance,console
  };
  context.window=context;
  vm.createContext(context);
  const run=code=>vm.runInContext(code,context);
  for(const name of ['archive','forecast','terrain','winter','app']){
    run(fs.readFileSync(path.join(__dirname,'../dashboard',name+'.js'),'utf8'));
  }
  return {run,el:element,frames,timers};
}

test('each hourly view follows its own field, with unchanged night-level decisions',()=>{
  const {el,run}=setup(1440,900);
  assert.match(el('#root').innerHTML,/Play the night/);
  assert.equal(el('#reading').textContent,'−2.7');
  const before=el('#action').innerHTML;
  el('#hour').value='0';
  el('#hour').oninput();
  assert.equal(el('#reading').textContent,'−0.3');
  assert.match(el('#caption').textContent,/18:30/);
  const [,air,surface,wind,cloud]=run('current().hours[0]');
  assert.equal(el('.weather>div:nth-child(2) b').textContent,wind.toFixed(1)+' m/s');
  assert.equal(el('.weather>div:nth-child(3) b').textContent,cloud+'%');
  assert.ok(air>surface);
  assert.match(el('#root').innerHTML,/<b>Air<\/b><b>Surface °C/);
  assert.equal(el('#action').innerHTML,before);
  el('#resetNight').onclick();
  assert.equal(el('#reading').textContent,'−2.7');
  run('selectField(1)');
  assert.equal(el('#reading').textContent,'−3.0');
  run('selectField(0)');
  el('#high').onclick();assert.match(el('#action').innerHTML,/Stay quiet/);
  el('#low').onclick();assert.match(el('#action').innerHTML,/Frost alert/);
  run("goDay('2026-12-19')");
  assert.doesNotMatch(el('#root').innerHTML,/id="playNight"/);
});
test('playback stops on a modal and the story works for both cost options',()=>{
  const {run,el,timers}=setup(390,844);
  el('#playNight').onclick();
  assert.equal(timers.size,1);
  [...timers.values()][0]();
  assert.match(el('#trackTitle').textContent,/19:30/);
  run('detail()');
  assert.equal(timers.size,0);
  run("M.close();location.hash='#winter';render();showStory()");
  assert.equal(timers.size,1);
  for(let i=0;i<3;i++)el('#nextStory').onclick();
  assert.match(el('#storyFrame').innerHTML,/4 \/ 8/);
  el('#nextStory').onclick();
  assert.equal(timers.size,0);
  run("M.close();reportPump=1;showStory()");
  for(let i=0;i<3;i++)el('#nextStory').onclick();
  assert.match(el('#storyFrame').innerHTML,/3 \/ 8/);
});
test('terrain renders and motion can be disabled without losing data',()=>{
  const {run,el,frames}=setup(360,790);
  const before=el('#reading').textContent;
  assert.equal(el('#motion').attributes['aria-pressed'],'true');
  el('#scene').onclick();
  assert.ok(el('body').classList.contains('moonlight'));
  el('#scene').onclick();
  assert.ok(!el('body').classList.contains('moonlight'));
  el('#motion').onclick();
  assert.equal(frames.size,0);
  assert.equal(el('#reading').textContent,before);
  run("location.hash='#terrain';render()");
  assert.match(el('#legend').textContent,/Elevation/);
  el('#lakes').onclick();
  assert.match(el('#legend').textContent,/27%/);
  el('#closer').onclick();
  el('#pool').onclick();
  assert.equal(el('#pool').attributes['aria-pressed'],'true');
  assert.equal(el('#land').attributes['aria-pressed'],'false');
  el('#mesh').onkeydown({key:'ArrowLeft',preventDefault(){}});
  el('#center').onclick();
  assert.equal(frames.size,0);
  assert.equal(setup(320,720,true).frames.size,0);
});
