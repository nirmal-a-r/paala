'use strict';
const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const {nights,fields,summary,grid,detection,costs,terrain}=window.PAALA;
let night='2026-01-07', field=0, cost=200, loss=10000, effect=50, destroy=()=>{};
const minimal=matchMedia('(prefers-reduced-motion: reduce)');
const paths={
  pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  leaf:'M3 21 15 9M6 18C-1 6 12 6 21 3q0 21-15 15',
  air:'M13 14V5a3 3 0 0 0-6 0v9a5 5 0 1 0 6 0m-3-6v10m7-12h4m-4 4h2',
  wind:'M2 8h10a3 3 0 1 0-3-3M2 12h17a3 3 0 1 0-3-3M4 16h9a3 3 0 1 1-3 3',
  cloud:'M7 19a5 5 0 0 1-1-10 7 7 0 0 1 13.5 2 4 4 0 0 1-.5 8Z',
  sound:'M3 9v6h4l5 4V5L7 9H3Zm13 0q3 3 0 6m3-9q6 6 0 12',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.6',
  arrow:'M4 12h16m-7-7 7 7-7 7',down:'m6 9 6 6 6-6',x:'M5 5l14 14M5 19 19 5',
  calendar:'M4 5h16v16H4zM8 3v5m8-5v5M4 11h16M8 15h2m4 0h2',
  hill:'m2 19 7-14 5 10 3-6 5 10H2zm4-8 3 2 3-2',tune:'M3 7h5m4 0h9M3 17h10m4 0h4M8 4v6h4V4H8zm5 10v6h4v-6h-4Z',
  mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 1 1-6 0zM5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6',
  bell:'M4 17c5-5-1-12 8-13 9 1 3 8 8 13H4m6 3q2 2 4 0M12 2v2',
  moon:'M21 14A9 9 0 1 1 10 3a8 8 0 0 0 11 11Z',
  pause:'M8 5v14M16 5v14',play:'M6 4v16l14-8Z', turn:'M4 6v5h5M4 11a8.5 8.5 0 1 1 1 6',
};
function icon(k){return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>'}
all('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));
const names=['Valley field','Hillside field'], money=n=>'₹'+Math.round(n).toLocaleString('en-IN');
const dateText=d=>new Date(d+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const temp=v=>Number(v).toFixed(1).replace('-','−')+'°';
const current=()=>nights[night][field], saved=()=>night==='2026-12-19', live=()=>night===window.liveDay;
const where=()=>live()?'Forecast':saved()?'Saved run':'Replay';
const page=()=>['#winter','#terrain'].includes(location.hash)?location.hash:'#field';
function scenario(r=current()){
  const benefit=(r.weight??r.p_damage)*loss*effect/100;
  return {benefit,alert:benefit>cost,net:benefit-cost,threshold:100*cost/(loss*effect/100)};
}
const selectField=i=>{
  const next=+i;if(next===field)return;
  field=next;
  if(page()==='#terrain'){
    // Leave the camera, selected layer and zoom untouched during comparison.
    all('button[data-field]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.field===field)));
    $('#inspect').innerHTML='Open '+names[field].toLowerCase()+' '+icon('arrow');
    $('#mesh').chooseField(field);
    return
  }
  transitionRender()
};
function transitionRender(){
  document.documentElement.dataset.to=page().slice(1);
  if(!document.startViewTransition || document.body.classList.contains('still')){
    render();return
  }
  // Scope snapshots to the changing content. The landscape moves independently.
  document.startViewTransition(render)
}
const goDay=d=>{night=d;$('#modal').close();if(page()!=='#field') location.hash='field';else transitionRender()};
const M=$('#modal');
function modal(markup){
  pauseReplay();
  $('#inside').innerHTML=markup;
  if(!M.open)M.showModal();
  M.scrollTop=0;
}
$('#close').onclick=()=>M.close();
M.onclick=e=>{if(e.target===M && (e.clientX<M.getBoundingClientRect().left||e.clientX>M.getBoundingClientRect().right||e.clientY<M.getBoundingClientRect().top||e.clientY>M.getBoundingClientRect().bottom))M.close()};
M.onclose=()=>{window.speechSynthesis?.cancel();recognition?.abort();recognition=null;$('#inside').replaceChildren()};
function dates(){
  modal(`<div class="label">Night archive · IST</div><h2>Choose a night</h2>
    <p>Replay a forecast issued before the 4 PM decision. Each night runs from 6 PM to 8 AM the next morning.</p>
    <div class="list">${[['2026-01-07','Pump cost changes the alert'],['2026-01-08','Two fields, different decisions'],['2026-01-04','Missing valley satellite view'],['2026-12-19','Saved ECMWF + GFS forecast']].map(([d,s])=>`<button data-night="${d}"><span><b>${dateText(d)}</b><small>${s}</small></span>${icon('arrow')}</button>`).join('')}</div>
    <label class="stack">Any night in the test winter<select id="selectDate">${Object.keys(nights).filter(d=>d<'2026-03').map(d=>`<option ${night===d?'selected':''} value="${d}">${dateText(d)}</option>`).join('')}</select></label>
    <div class="row"><button id="choose" class="primary">View night ${icon('arrow')}</button><button class="pill" id="fetchNow">Check tonight</button></div><p id="status" role="status">Tonight uses Open-Meteo for these two demo locations. Replays work offline.</p>`);
  bindNights();$('#choose').onclick=()=>goDay($('#selectDate').value);
  $('#fetchNow').onclick=async e=>{
    const status=$('#status'),button=e.currentTarget;
    button.disabled=true;status.textContent='Getting both forecasts…';
    try{
      let data;
      if(location.protocol.startsWith('http')){
        try{
          const res=await fetch('api/tonight',{signal:AbortSignal.timeout(10000),cache:'no-store'});
          if(res.ok && res.headers.get('Content-Type')?.includes('application/json'))data=await res.json();
        }catch{}
      }
      if(!data)data=await weather.getTonight(fields);
      if(data.results.length!==2||data.results.some((r,i)=>r.field_id!==fields[i].field_id||r.date!==data.date||!Number.isFinite(r.risk_score)))throw Error();
      if(!status.isConnected)return;
      window.liveDay=data.date;nights[data.date]=data.results;goDay(data.date);
    }catch{status.textContent='No current forecast available. The selected replay is unchanged. Check your internet connection and retry.';button.disabled=false}
  }
}
function bindNights(){all('[data-night]').forEach(b=>b.onclick=()=>{field=+(b.dataset.f??field);goDay(b.dataset.night)})}
$('#date').onclick=dates;
function readout(r){
  const x=r.inputs;
  const reasons=[x.cloud_pct<=20?'clear skies':null,x.wind_ms<=1.5?'light winds':null,x.terrain_susceptibility>.55?'low ground':null].filter(Boolean);
  const why=reasons.length?new Intl.ListFormat('en').format(reasons):'the overnight forecast';
  return why.charAt(0).toUpperCase()+why.slice(1)+'. '+(scenario(r).alert?'Protection could be worth the cost.':'The estimated benefit does not exceed the cost.');
}
function fieldPage(){
  let r=current(), x=r.inputs;
  return `<section class="overview">
    <div class="brief">
      <div class="location">${icon('pin')} Nainital, Uttarakhand <span></span> ${icon('leaf')} Potato</div>
      <div class="fieldHeading"><h1>${names[field]}</h1><button id="fastDecision" aria-label="Jump to protection decision"></button></div>
      <div class="temperature"><span id="reading">${temp(x.surface_est_min_c).slice(0,-1)}</span><em>°C</em></div>
      <button class="flat muted" id="details"><span id="caption">Estimated surface low</span> ${icon('info')}</button>
      <div class="weather">${[['air','Air low',temp(x.t2m_min_c)+'C'],['wind','Wind',x.wind_ms.toFixed(1)+' m/s'],['cloud','Cloud',x.cloud_pct+'%']].map(([k,l,v])=>`<div>${icon(k)} <span>${l}</span><b>${v}</b></div>`).join('')}</div>
      <div class="row"><button class="primary" id="listen">${icon('sound')} Listen in Hindi</button><button class="flat" id="hourly">Night details ${icon('arrow')}</button></div>
    </div>
    <div class="landmarks" aria-label="Choose an illustrative field">${nights[night].map((a,i)=>`<button class="marker m${i}" data-field="${i}" aria-pressed="${field===i}"><span>${names[i]} <strong id="pin${i}">${temp(a.inputs.surface_est_min_c)}C</strong></span><i></i></button>`).join('')}</div>
    ${r.hours?playbackPanel(r.hours):''}
    </section>
    <section class="console glass">
      <div class="risk"><div class="dial" style="--risk:${r.risk_score*3.6}deg"><strong>${r.risk_score}</strong><small>/ 100</small></div><div><h3>Frost risk</h3><p>${r.model_range[0]===r.model_range[1] && !saved()&&!live()?'ECMWF · 1 model':'Model range '+r.model_range.join('–')}</p><button class="text" id="riskInfo">Why this score? ${icon('arrow')}</button></div></div>
      <div class="control"><div class="spread"><label for="cost">Protection cost</label><output id="amount"></output></div>
      <input type="range" id="cost" min="200" max="1500" step="10" value="${cost}">
      <div class="spread"><button class="text" id="low">₹200 · Electric</button><button class="text" id="high">₹1,500 · Diesel</button></div></div>
      <div class="decision"><div class="spread"><h3 id="action" aria-live="polite"></h3><button class="circle" aria-label="Edit cost assumptions" id="edit">${icon('tune')}</button></div><p id="reason"></p><button class="text" id="why"></button></div>
    </section>
    <footer><span>${icon('moon')} ${where()} · ${dateText(night)} · ${live()?"Updated on request":"4 PM IST scenario"}</span><span>Illustrative locations · Uncalibrated cost scenario</span></footer>`;
}
function updateCost(){
  const d=scenario();
  $('#cost').style.setProperty('--pct',((cost-200)/13)+'%');
  $('#amount').textContent=money(cost);
  $('.decision').classList.toggle('triggered',d.alert);
  $('#cost').setAttribute('aria-valuetext',money(cost));
  $('#fastDecision').className=d.alert?'alert':'quiet';
  $('#fastDecision').innerHTML=icon(d.alert?'bell':'moon')+(d.alert?'Alert':'Quiet');
  $('#action').className=d.alert?'alert':'quiet';
  $('#action').innerHTML=icon(d.alert?'bell':'moon')+(d.alert?'Frost alert':'Stay quiet');
  $('#reason').textContent=readout(current());
  $('#why').innerHTML='View cost breakdown '+icon('arrow');
}
function editCosts(){
  modal(`<div class="label">Protection scenario</div><h2>Is it worth acting?</h2>
  <p>Try your own assumptions for one field. The risk score stays fixed when the price changes.</p>
  ${[['price','Protection cost',cost,200,1500,10],['loss','Loss if damaged',loss,1000,50000,500],['effect','Loss prevented',effect,5,100,5]].map(([id,l,v,min,max,s])=>`<label class="stack"><span class="spread">${l}<output id="${id}Out"></output></span><input id="${id}" type="range" min="${min}" max="${max}" step="${s}" value="${v}"></label>`).join('')}
  <div id="math" class="inset"></div><p>The engine uses a provisional weight because the fit winter had no satellite freezes. This is a scenario, not a measured probability or guaranteed savings.</p><button class="primary" id="reset">Reset assumptions</button>`);
  function recalc(){
    cost=+$('#price').value;loss=+$('#loss').value;effect=+$('#effect').value;
    $('#priceOut').textContent=money(cost);$('#lossOut').textContent=money(loss);$('#effectOut').textContent=effect+'%';
    const d=scenario(), w=current().weight??current().p_damage;
    $('#math').innerHTML=`<h3>${d.alert?'Frost alert':'Stay quiet'} · ${d.net<0?'−':'+'}${money(Math.abs(d.net))} estimated net</h3><p>${w.toFixed(3)} scenario weight × ${money(loss)} × ${effect}% ≈ ${money(d.benefit)} estimated benefit. Alert only if this exceeds ${money(cost)}. Break-even weight: ${d.threshold.toFixed(2)}%.</p>`;
    $('#cost').value=cost;updateCost()
  }
  all('#inside input').forEach(el=>el.oninput=recalc);
  $('#reset').onclick=()=>{$('#price').value=200;$('#loss').value=10000;$('#effect').value=50;recalc()};recalc()
}
function detail(){
  const r=current(),x=r.inputs, h=r.hours;
  const curve=(idx,color)=>{
    const v=h.flatMap(a=>a.slice(1,3)), min=Math.min(-1,...v),max=Math.max(...v,1);
    let points=h.map((a,i)=>[15+i*370/(h.length-1),110-(a[idx]-min)*94/(max-min)]);
    return `<polyline points="${points.join(' ')}" stroke="${color}" fill="none" stroke-width="2.5"/>${points.map(([a,b])=>`<circle cx="${a}" cy="${b}" r="2.8" fill="${color}"/>`).join('')}`
  };
  modal(`<div class="label">${dateText(night)} · ${names[field]}</div><h2>From air to surface</h2><p>On clear, calm nights, a crop surface can cool faster than the air two metres above it. Cold air can also settle in low ground.</p>
    <div class="inset"><div class="spread"><span>Air low ${temp(x.t2m_min_c)}C</span><span class="cyan">Surface low ${temp(x.surface_est_min_c)}C</span></div>
    ${h?`<svg viewBox="0 0 400 124" class="chart">${curve(1,'#ffc394')+curve(2,'#90efff')}</svg><div class="spread">${[0,4,9,h.length-1].map(i=>'<small>'+h[i][0]+'</small>').join('')}</div>`:'<p>Hourly series unavailable for this run.</p>'}</div>
    <h3>Frost risk · ${r.risk_score} / 100</h3><p>The score rises with the depth and duration of estimated cooling below −1°C, a 2°C buffer above the potato reference of −3°C. This field spent ${x.hours_below_threshold} h at or below −3°C. The score is not a percentage.</p>
    <p>Terrain susceptibility ${x.terrain_susceptibility.toFixed(2)} / 1 · ${h&&!live()?'ECMWF 00 UTC replay, times in IST.':'Model disagreement range '+r.model_range.join('–')+'.'} ${saved()?'Saved on 19 Dec at 15:23 IST.':''}</p>
    ${h&&!live()?`<p>NASA Aqua MODIS · ${r.modis==null?'No usable observation. Missing nights are excluded.':temp(r.modis)+'C at the 1 km pixel. '+(r.frozen?'Surface freezing indicated.':'No surface freeze indicated.')}</p>`:''}<button id="seeTerrain" class="primary">Compare terrain ${icon('arrow')}</button>`);
  $('#seeTerrain').onclick=()=>{M.close();location.hash='terrain'}
}
let recognition=null;
function listen(){
  const r=current(), d=scenario();
  const intro='यह '+dateText(night).replace('Jan','जनवरी').replace('Dec','दिसंबर').replace('Feb','फ़रवरी')+' का '+(live()?'पूर्वानुमान':'पुराना अनुमान')+' है। ';
  const who=field?'ढलान वाले खेत':'घाटी वाले खेत';
  const answers=[
    intro+who+' में पाले का जोखिम स्कोर सौ में से '+r.risk_score+' है। '+(d.alert?'इस उदाहरण में बचाव का खर्च अनुमानित फ़ायदे से कम है।':'इस उदाहरण में बचाव का खर्च अनुमानित फ़ायदे से कम नहीं है।')+' निर्णय से पहले स्थानीय कृषि सलाह देखें।',
    'साफ़ आसमान और हल्की हवा में पत्तियाँ हवा से ज़्यादा ठंडी हो सकती हैं। ठंडी हवा घाटी में जमा हो सकती है।',
    'इस खेत में बचाव की लागत '+cost+' रुपये मानी गई है। यह केवल एक उदाहरण है।',
    'यह अनुमान सिर्फ़ आलू के लिए है। गेहूँ और सिंचाई के बारे में स्थानीय कृषि अधिकारी की सलाह लें।'
  ];
  modal(`<div class="label">Hindi audio · Device voice</div><h2 lang="hi">खेत का हाल</h2><p>${names[field]} · ${dateText(night)} · ${d.alert?'Alert preview':'Quiet night · on request only'}</p>
    <div class="inset" lang="hi" id="transcript"></div><div class="row"><button class="primary" id="play">${icon('play')} Play</button><button id="ask" class="pill">${icon('mic')} Ask in Hindi</button></div>
    <p id="speechStatus" role="status"></p><div class="list">${['Forecast summary','पाला क्यों पड़ता है?','बचाव का खर्च कितना है?','गेहूँ को भी पानी दूँ?'].map((q,i)=>`<button data-answer="${i}">${q} ${icon('sound')}</button>`).join('')}</div><p>Optional microphone input uses your browser’s speech service and may send audio for recognition. The three topics above use fixed answers.</p>`);
  let last=0;
  function say(i){
    last=i;const text=answers[i], status=$('#speechStatus');
    $('#transcript').textContent=text;
    if(!window.speechSynthesis){status.textContent='Hindi audio unavailable. Read the transcript above.';return}
    const ss=speechSynthesis;ss.cancel();
    const u=new SpeechSynthesisUtterance(text);u.lang='hi-IN';u.rate=.92;
    const v=ss.getVoices().find(v=>v.lang.startsWith('hi'));
    if(v)u.voice=v;
    status.textContent='Preparing voice…';
    u.onstart=()=>{status.textContent='Playing Hindi audio';$('#play')?.setAttribute('data-on','1')};
    u.onend=()=>{status.textContent='Playback complete.';$('#play')?.removeAttribute('data-on')};
    u.onerror=()=>status.textContent='Hindi playback unavailable on this device. Try a question below or read the transcript.';
    ss.speak(u);
  }
  $('#play').onclick=()=>say(last);
  all('[data-answer]').forEach(b=>b.onclick=()=>say(+b.dataset.answer));
  $('#ask').onclick=()=>{
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition,status=$('#speechStatus');
    if(!SR){status.textContent='Voice input unavailable. Choose a question below.';return}
    window.speechSynthesis?.cancel();recognition?.abort();recognition=new SR();recognition.lang='hi-IN';
    recognition.onresult=e=>{
      const q=e.results[0][0].transcript;
      if(/गेह|पानी|सिंचाई/.test(q))say(3);
      else if(/दाम|खर्च|लागत|रुप/.test(q))say(2);
      else if(/क्यों|कैसे|हवा/.test(q))say(1);
      else if(/जोखिम|मौसम|पाला/.test(q))say(0);
      else status.textContent='Please choose one of the questions below.'
    };
    recognition.onerror=()=>status.textContent='No voice input received. Tap a question below.';
    recognition.start();status.textContent='Listening for a Hindi question…'
  };say(0)
}

function terrainPage(){
  return `<section class="page"><div class="label">Nainital · ${dateText(night)}</div><h1>Two fields, 1.4 km apart.</h1>
  <p class="lead">Cold air can pool in the valley. Higher ground can still start colder. Explore both effects.</p>
  <div class="terrain"><div class="glass relief">
  <div class="spread">
    <div class="switch" role="group" aria-label="Terrain layer">
      <button id="land">Elevation</button><button id="pool">Cold air</button><button id="lakes">Water</button>
    </div>
    <div class="camera">
      <span id="bearing" aria-label="North">N</span>
      <button class="circle" id="farther" aria-label="Zoom out">−</button>
      <button class="circle" id="closer" aria-label="Zoom in">+</button>
      <button class="circle" id="center" aria-label="Reset view">${icon('turn')}</button>
    </div>
  </div>
  <div id="sample"></div>
  <canvas id="mesh" aria-label="Regional terrain. Drag or use the arrow keys to turn and tilt the map." aria-describedby="legend" tabindex="0"></canvas>
  <div class="spread legend"><i id="layerKey"></i><span id="legend" aria-live="polite"></span><small>Drag to rotate</small></div></div>
  <div class="compare">${nights[night].map((r,i)=>`<button class="glass site" data-field="${i}" aria-pressed="${i===field}"><div class="spread"><h3>${names[i]}</h3><span>${Math.round(fields[i].elevation_m).toLocaleString('en-IN')} m</span></div>
  <div class="spread"><strong>${temp(r.inputs.surface_est_min_c)}C</strong><span>Risk ${r.risk_score}/100</span></div>
  <p>Air ${temp(r.inputs.t2m_min_c)}C · Pooling index ${r.inputs.terrain_susceptibility.toFixed(2)}</p></button>`).join('')}
  <button id="inspect" class="primary">Open ${names[field].toLowerCase()} ${icon('arrow')}</button></div></div>
  <p class="note">AWS Terrain Tiles and ESA WorldCover · Elevation and water use 1 km cells. Heights are exaggerated. Pins mark the nearest cells. The cold-air layer uses finer terrain samples. Tap a location for its cell averages.</p></section>`;
}
let reportPump=0;
function report(){
  let methods=[reportPump,4,5], cmp=detection[reportPump], frozen=cmp.caught+cmp.missed;
  const item=(r,i,d)=>{
    if(!r.hours||r.frozen==null)return '';
    let a=(r.weight??r.p_damage)*5000>(reportPump?1500:200);
    let state=r.frozen?(a?'caught':'miss'):(a?'false':'ok');
    return `<button class="cell ${state}" data-f="${i}" data-night="${d}" title="${dateText(d)} · ${names[i]} · ${state}" aria-label="${dateText(d)} ${names[i]} ${state}"></button>`
  };
  let tiles=Object.entries(nights).map(([d,rows])=>rows.map((r,i)=>item(r,i,d)).join('')).join('');
  return `<section class="page"><div class="spread"><div class="label">Winter report · Dec 2025 – Feb 2026</div><div class="switch"><button id="electric" aria-pressed="${!reportPump}">₹200 Electric</button><button id="diesel" aria-pressed="${!!reportPump}">₹1,500 Diesel</button></div></div>
  <h1>${cmp.caught} of ${frozen} freezes flagged.</h1><p class="lead">NASA Aqua MODIS indicated surface freezing on 8 of 128 clear field-nights. The air-only rule caught one.</p>
  <div class="report">
  <article class="glass"><h3>Every clear field-night</h3><p>Select any square to replay its forecast.</p><div class="tiles">${tiles}</div>
  <div class="key">${[['caught',cmp.caught,'Caught'],['miss',cmp.missed,'Missed'],['false',cmp.false_alarms,'False alarm'],['ok',cmp.correct_quiet,'Correct quiet']].map(([c,n,l])=>`<span><i class="${c}"></i>${n} ${l}</span>`).join('')}</div></article>
  <article class="glass"><h3>What would each rule cost?</h3><p>Illustrative loss ₹10,000 · 50% prevented</p><table><thead><tr><th>Rule</th><th>Hits</th><th>False alerts</th><th>Cost</th></tr></thead><tbody>
  ${methods.map((m,i)=>`<tr><td>${['Paala','Air ≤ 0°C','Bulletins*'][i]}</td><td>${detection[m].caught}</td><td>${detection[m].false_alarms}</td><td>${money(costs[[0,4,6][i]+reportPump].total_inr)}</td></tr>`).join('')}</tbody></table>
  <small>*Only four district bulletins were checked. Costs include assumed losses and protection expenses.</small></article></div>
  <p class="note">52 field-nights had no usable satellite view. The fit winter contained zero proxy freezes, so the cost model remains uncalibrated. A satellite freeze cannot confirm crop damage.</p>
  <div class="row"><button id="story" class="primary">${icon('play')} Play winter story</button><button id="science" class="pill">Satellite check & methods ${icon('arrow')}</button></div></section>`
}
function science(){
 modal(`<div class="label">Independent surface check</div><h2>What did terrain add?</h2>
 <p>Across ${terrain.pixels.toLocaleString('en-IN')} pixels and 57 test nights, adding terrain to weather and elevation reduced temperature error (RMSE) from 1.863°C to 1.839°C. The improvement was small.</p>
 <p>Aqua MODIS observes near 1:30 AM. Its 1 km pixels cannot resolve individual plants or the coldest part of every night. Five surface freezes were on the hillside pixel and three in the valley.</p>
 <p>Forecasts came from archived ECMWF runs at 00 UTC. The 2024–25 fit winter had no clear-sky freezes at these two pixels. We kept the original scenario mapping fixed for 2025–26.</p>
 <a class="text" href="https://github.com/nirmal-a-r/paala/blob/main/backtest/results/RESULTS.md" target="_blank" rel="noopener">Read the complete backtest ${icon('arrow')}</a>`);
}
function guide(){
 modal(`<div class="label">Paala · पाला</div><h2>Is protection worth it?</h2>
 <p>A potato grower has one decision before nightfall. Should they spend money protecting the crop? Try the valley on 7 January, then move the cost from ₹200 to ₹1,500.</p>
 <h3>01 &nbsp; Estimate the surface low</h3><p>ECMWF air temperature, wind and cloud cover meet local elevation and slope from AWS Open Data. The two sites are examples. The lake and moonlit valley are scenic backdrops. Open 3D terrain to see the geographic data.</p>
 <h3>02 &nbsp; Compare costs</h3><p>A provisional weight × potential loss × preventable share gives a scenario benefit. Only a benefit above cost triggers an alert. The cost decision covers the full night, even as you drag through the hours. Verify local conditions before acting.</p>
 <h3>03 &nbsp; Check the evidence</h3><p>Listen in Hindi using the browser, or explore the winter report. The replay runs offline. The AWS scheduler and Telegram integration require deployment.</p>
 <div class="inset"><h3>AWS Lambda Powertools · v${window.PAALA.tools}</h3><p>Local replay · Structured metrics</p><code>service &nbsp; paala-replay<br>scored &nbsp; ${summary.scored} field-nights<br>caught &nbsp; ${summary.caught} &nbsp; missed &nbsp; ${summary.missed}<br>alerts &nbsp; ${summary.alerts} &nbsp; false &nbsp;&nbsp; ${summary.falseAlarms}</code></div>
 <button class="primary" data-night="2026-01-07" data-f="0" id="start">Try the valley ${icon('arrow')}</button>`);
 $('#start').onclick=()=>{cost=200;effect=50;loss=10000;field=0;goDay('2026-01-07')}
}
$('#guide').onclick=guide;
function render(){
  destroy();destroy=()=>{};
  const p=page();
  document.body.dataset.page=p.slice(1);
  document.body.dataset.field=field?'slope':'valley';
  winter.climate(current().inputs.surface_est_min_c,null,current().inputs.wind_ms);
  all('nav a').forEach(a=>a.setAttribute('aria-current',a.hash===p?'page':'false'));
  $('#date').innerHTML=icon('calendar')+'<span>'+where()+' · </span>'+dateText(night)+icon('down');
  $('#root').innerHTML=p==='#terrain'?terrainPage():p==='#winter'?report():fieldPage();
  all('button[data-field]').forEach(b=>b.onclick=()=>selectField(b.dataset.field));
  if(p==='#field'){
    $('#cost').oninput=e=>{cost=+e.target.value;updateCost()};
    $('#low').onclick=()=>{$('#cost').value=cost=200;updateCost()};
    $('#high').onclick=()=>{$('#cost').value=cost=1500;updateCost()};
    $('#why').onclick=$('#edit').onclick=editCosts;
    $('#details').onclick=$('#hourly').onclick=$('#riskInfo').onclick=detail;
    $('#listen').onclick=listen;
    $('#fastDecision').onclick=()=>{
      $('.console').scrollIntoView({behavior:document.body.classList.contains('still')?'instant':'smooth',block:'center'});
      $('#cost').focus({preventScroll:true})
    };
    updateCost();
    if(current().hours)destroy=mountPlayback(current());
  }else if(p==='#terrain'){
    destroy=mountTerrain($('#mesh'),grid,field);$('#inspect').onclick=()=>location.hash='field'
  }else{
    $('#electric').onclick=()=>{reportPump=0;render()};
    $('#diesel').onclick=()=>{reportPump=1;render()};
    $('#science').onclick=science;$('#story').onclick=showStory;
    all('.cell').forEach(b=>b.onclick=()=>{field=+b.dataset.f;cost=reportPump?1500:200;loss=10000;effect=50;goDay(b.dataset.night)})
  }
}
window.addEventListener('hashchange',()=>{M.close();scrollTo(0,0);transitionRender()});


let pauseReplay=()=>{};
// Keep both lines and the draggable cursor on the same temperature scale.
function chartScale(hours){
  const values=hours.map(h=>h[2]), both=hours.flatMap(h=>h.slice(1,3));
  const low=Math.min(...both,-.2), high=Math.max(...both,.2);
  const px=i=>400*i/(values.length-1),py=v=>4+(high-v)*39/(high-low);
  return {px,py,values,coldest:values.indexOf(Math.min(...values))}
}
function playbackPanel(hours){
  const {px,py,values,coldest}=chartScale(hours);
  const points=values.map((v,i)=>px(i)+','+py(v)).join(' ');
  const air=hours.map((v,i)=>px(i)+','+py(v[1])).join(' ');
  return `<div class="playback" role="group" aria-label="Hourly surface temperature replay">
    <button id="playNight" class="circle" aria-label="Play night">${icon('play')}</button>
    <div class="track">
      <div class="trackHead"><span id="trackTitle">Play the night</span><button id="resetNight" title="Show overnight low">Night low ${icon('turn')}</button></div>
      <div class="plot">
        <svg viewBox="0 0 400 48" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="surfaceFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#92f6ff" stop-opacity=".35"/><stop offset="1" stop-color="#92f6ff" stop-opacity=".015"/></linearGradient></defs>
          <polygon points="0,48 ${points} 400,48" stroke="none" fill="url(#surfaceFill)"/>
          <path d="M0 ${py(0)} H400" stroke="#fff8" stroke-width="1" stroke-dasharray="4 5"/>
          <polyline points="${air}" stroke="#ffcb98" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
          <polyline points="${points}" stroke="#a9f6ff" stroke-width="2" vector-effect="non-scaling-stroke"/>
        </svg>
        <i id="playhead" style="left:${px(coldest)/4}%;top:${py(values[coldest])/48*100}%"></i>
        <input type="range" id="hour" min="0" max="${values.length-1}" value="${coldest}" step="1" aria-label="Forecast hour, Indian Standard Time">
      </div>
      <div class="timeMarks"><span>${hours[0][0]}</span><span><b>Air</b><b>Surface °C</b></span><span>${hours.at(-1)[0]} IST</span></div>
    </div></div>`
}
function mountPlayback(r){
  const h=r.hours, bar=$('#hour'),play=$('#playNight'),head=$('#playhead'),title=$('#trackTitle');
  const {coldest,py}=chartScale(h);
  function updateReading(node,next){
    if(node.textContent===next)return;
    if(node.textContent&&!document.body.classList.contains('still')){
      node.animate?.([{opacity:.65,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],
        {duration:320,easing:'ease-out'})
    }
    node.textContent=next
  }
  let timer=null,pos=-1;
  const pause=()=>{
    clearInterval(timer);timer=null;
    play.innerHTML=icon('play');play.setAttribute('aria-label','Play night');
    play.classList.remove('active');
  };
  pauseReplay=pause;
  function show(i){
    const whole=i<0, selected=whole?coldest:i;
    pos=i;bar.value=selected;
    const [time,air,value,wind,cloud]=h[selected];
    const breeze=whole||wind==null?r.inputs.wind_ms:wind;
    const cover=whole||cloud==null?r.inputs.cloud_pct:cloud;
    const phase=selected/(h.length-1);
    head.style.left=phase*100+'%';
    head.style.top=py(value)*100/48+'%';
    bar.setAttribute('aria-valuetext',time+' IST, surface '+value+' degrees Celsius, air '+air+' degrees Celsius');
    updateReading($('#reading'),temp(whole?r.inputs.surface_est_min_c:value).slice(0,-1));
    $('.weather>div:nth-child(2) span').textContent=!whole&&wind==null?'Avg wind':'Wind';
    $('.weather>div:nth-child(3) span').textContent=!whole&&cloud==null?'Avg cloud':'Cloud';
    updateReading($('.weather>div:nth-child(2) b'),breeze.toFixed(1)+' m/s');
    updateReading($('.weather>div:nth-child(3) b'),cover+'%');
    $('#caption').textContent=whole?'Estimated surface low':'Est. surface at '+time+' IST';
    const first=$('.weather>div');
    first.querySelector('span').textContent=whole?'Air low':'Air temp';
    updateReading(first.querySelector('b'),temp(whole?r.inputs.t2m_min_c:air)+'C');
    title.textContent=whole?'Play the night':time+' IST · '+temp(value)+'C';
    $('#resetNight').disabled=whole;
    $('#playNight').title=whole?'Play the forecast hour by hour':'Play or pause the hourly forecast';
    nights[night].forEach((v,j)=>{
      const marker=whole?v.inputs.surface_est_min_c:v.hours?.find(a=>a[0]===time)?.[2];
      $('#pin'+j).classList.toggle('subzero',marker!=null&&marker<=0);
      updateReading($('#pin'+j),marker==null?'—':temp(marker)+'C');
    });
    winter.climate(value,whole?null:phase,breeze)
  }
  play.onclick=()=>{
    if(timer){pause();return}
    show(pos<0||pos===h.length-1?0:pos);
    play.innerHTML=icon('pause');play.setAttribute('aria-label','Pause night');play.classList.add('active');
    timer=setInterval(()=>{if(pos===h.length-1){pause();show(-1)}else show(pos+1)},1250)
  };
  bar.oninput=()=>{pause();show(+bar.value)};
  $('#resetNight').onclick=()=>{pause();show(-1)};
  document.addEventListener('visibilitychange',pause);
  show(-1);
  return ()=>{pause();pauseReplay=()=>{};document.removeEventListener('visibilitychange',pause)}
}

function showStory(){
  const comparison=detection[reportPump], allEvents=comparison.caught+comparison.missed;
  const cards=[
    ['The winter in numbers','90','nights in Nainital','Two potato fields, 1.4 km apart. We replayed the forecast available each afternoon before sunset.'],
    ['Seen from space',String(summary.scored),'clear field-nights','NASA Aqua MODIS saw '+allEvents+' surface freezes. We left out 52 field-nights with no usable satellite view.'],
    ['The simple air rule','1 / '+allEvents,'freezes caught','What if we only checked for air at or below 0°C? Cold crop surfaces can go unnoticed on clear, calm nights.'],
    [reportPump?'Diesel · ₹1,500 per night':'Electric · ₹200 per night',comparison.caught+' / '+allEvents,'freezes flagged by Paala',comparison.alerts+' alerts, '+comparison.missed+' missed freezes and '+comparison.false_alarms+' false alarm. These are satellite observations of the ground. Crop damage is unknown.'],
    ['A decision before dark','₹200','or ₹1,500?','On 7 January, the valley scored 51. Changing the pump cost changed the decision. Replay it yourself with the same forecast and an illustrative cost model.']
  ];
  let slide=0,playing=!minimal.matches&&!document.body.classList.contains('still'),timer;
  M.classList.add('story');
  M.setAttribute('aria-label','Winter story');
  modal('<div id="storyFrame"></div>');
  const frame=$('#storyFrame');
  function paint(){
    clearTimeout(timer);
    const [tag,stat,headline,copy]=cards[slide];
    frame.dataset.slide=slide;
    frame.innerHTML=`<div class="storySteps">${cards.map((c,i)=>`<button data-step="${i}" class="${i<=slide?'lit':''}" aria-label="Story ${i+1}"></button>`).join('')}</div>

    <div class="storyBody" aria-live="polite"><div class="label">0${slide+1} &nbsp; / &nbsp; ${tag}</div>
    <strong>${stat}</strong><h2>${headline}</h2><p>${copy}</p></div>
    <div class="storyButtons"><button class="circle" aria-label="Previous slide" id="prevStory" ${slide===0?'disabled':''}>${icon('arrow')}</button>
    <button class="circle" id="holdStory" aria-label="${playing?'Pause':'Resume'} story">${icon(playing?'pause':'play')}</button>
    <button class="primary" id="nextStory">${slide===cards.length-1?'Try the valley':'Next'} ${icon('arrow')}</button></div>`;
    $('#prevStory').onclick=()=>move(slide-1);
    $('#nextStory').onclick=()=>move(slide+1);
    $('#holdStory').onclick=()=>{playing=!playing;if(playing&&slide===cards.length-1)slide=0;paint();$('#holdStory').focus()};
    all('[data-step]').forEach(b=>b.onclick=()=>move(+b.dataset.step));
    if(playing)timer=setTimeout(()=>move(slide+1),7600);
  }
  function move(i){
    if(i<0)return;
    if(i>=cards.length){field=0;cost=200;loss=10000;effect=50;goDay('2026-01-07');return}
    slide=i;if(i===cards.length-1)playing=false;paint()
  }
  const keys=e=>{if(e.key==='ArrowRight')move(slide+1);if(e.key==='ArrowLeft')move(slide-1)};
  let touchX=null;
  frame.addEventListener('touchstart',e=>{touchX=e.touches[0].clientX},{passive:true});
  frame.addEventListener('touchend',e=>{
    const delta=e.changedTouches[0].clientX-touchX;
    if(touchX!==null&&Math.abs(delta)>60)move(slide+(delta<0?1:-1));
    touchX=null
  },{passive:true});
  const stall=()=>{if(document.hidden&&M.open){playing=false;paint()}};
  M.addEventListener('keydown',keys);
  document.addEventListener('visibilitychange',stall);
  M.addEventListener('close',()=>{
    clearTimeout(timer);M.classList.remove('story');M.removeAttribute('aria-label');M.removeEventListener('keydown',keys);
    document.removeEventListener('visibilitychange',stall)
  },{once:true});
  paint();
}
window.speechSynthesis?.getVoices();
render();
