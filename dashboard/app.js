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
  play:'M6 4v16l14-8Z', turn:'M4 6v5h5M4 11a8.5 8.5 0 1 1 1 6',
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
const selectField=i=>{field=+i;render()};
const goDay=d=>{night=d;$('#modal').close();if(page()!=='#field') location.hash='field';else render()};
const M=$('#modal');
function modal(markup){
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
  return why.charAt(0).toUpperCase()+why.slice(1)+'. '+(scenario(r).alert?'Protection could be worth the cost.':'The estimated benefit falls short of the cost.');
}
function fieldPage(){
  let r=current(), x=r.inputs;
  return `<section class="overview">
    <div class="brief">
      <div class="location">${icon('pin')} Nainital, Uttarakhand <span></span> ${icon('leaf')} Potato</div>
      <h1>${names[field]}</h1>
      <div class="temperature">${temp(x.surface_est_min_c)}<em>C</em></div>
      <button class="flat muted" id="details">Estimated surface low ${icon('info')}</button>
      <div class="weather">${[['air','Air low',temp(x.t2m_min_c)+'C'],['wind','Wind',x.wind_ms.toFixed(1)+' m/s'],['cloud','Cloud',x.cloud_pct+'%']].map(([k,l,v])=>`<div>${icon(k)} <span>${l}</span><b>${v}</b></div>`).join('')}</div>
      <div class="row"><button class="primary" id="listen">${icon('sound')} Listen in Hindi</button><button class="flat" id="hourly">Night details ${icon('arrow')}</button></div>
    </div>
    <div class="landmarks" aria-label="Choose an illustrative field">${nights[night].map((a,i)=>`<button class="marker m${i}" data-field="${i}" aria-pressed="${field===i}"><span>${names[i]} <strong>${temp(a.inputs.surface_est_min_c)}C</strong></span><i></i></button>`).join('')}</div>
    </section>
    <section class="console glass">
      <div class="risk"><div class="dial" style="--risk:${r.risk_score*3.6}deg"><strong>${r.risk_score}</strong><small>/ 100</small></div><div><h3>Frost risk</h3><p>${r.model_range[0]===r.model_range[1] && !saved()&&!live()?'ECMWF · 1 model':'Model range '+r.model_range.join('–')}</p><button class="text" id="riskInfo">Why this score? ${icon('arrow')}</button></div></div>
      <div class="control"><div class="spread"><label for="cost">Protection cost</label><output id="amount"></output></div>
      <input type="range" id="cost" min="200" max="1500" step="10" value="${cost}">
      <div class="spread"><button class="text" id="low">₹200 · Electric</button><button class="text" id="high">₹1,500 · Diesel</button></div></div>
      <div class="decision"><div class="spread"><h3 id="action" aria-live="polite"></h3><button class="circle" aria-label="Edit cost assumptions" id="edit">${icon('tune')}</button></div><p id="reason"></p><button class="text" id="why"></button></div>
    </section>
    <footer><span>${icon('moon')} ${where()} · ${dateText(night)} · ${live()?"Updated on request":"4 PM IST scenario"}</span><span>Illustrative fields · Uncalibrated cost scenario</span></footer>`;
}
function updateCost(){
  const d=scenario();
  $('#cost').style.setProperty('--pct',((cost-200)/13)+'%');
  $('#amount').textContent=money(cost);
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
    const v=h.flatMap(a=>a.slice(1)), min=Math.min(-1,...v),max=Math.max(...v,1);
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
  <div class="terrain"><div class="glass relief"><div class="spread"><h3>Terrain Tiles · AWS Open Data</h3><button class="circle" aria-label="Reset rotation" id="center">${icon('turn')}</button></div>
  <canvas id="mesh" aria-label="3D regional terrain. Drag or use arrow keys to rotate." tabindex="0"></canvas>
  <div class="spread legend"><span>Low pooling</span><i></i><span>High</span><small>Drag to rotate</small></div></div>
  <div class="compare">${nights[night].map((r,i)=>`<button class="glass site" data-field="${i}" aria-pressed="${i===field}"><div class="spread"><h3>${names[i]}</h3><span>${Math.round(fields[i].elevation_m).toLocaleString('en-IN')} m</span></div>
  <div class="spread"><strong>${temp(r.inputs.surface_est_min_c)}C</strong><span>Risk ${r.risk_score}/100</span></div>
  <p>Air ${temp(r.inputs.t2m_min_c)}C · Pooling index ${r.inputs.terrain_susceptibility.toFixed(2)}</p></button>`).join('')}
  <button id="inspect" class="primary">Open ${names[field].toLowerCase()} ${icon('arrow')}</button></div></div>
  <p class="note">Regional relief · 1 km cells, height exaggerated. Dots mark the nearest cells. The engine uses finer terrain samples around each illustrative field. Colour shows susceptibility to cold air pooling.</p></section>`;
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
  <button id="science" class="pill">Satellite check & methods ${icon('arrow')}</button></section>`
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
 <h3>01 &nbsp; Estimate the surface low</h3><p>ECMWF air temperature, wind and cloud cover meet local elevation and slope from AWS Open Data. The illustrated valley represents two example sites.</p>
 <h3>02 &nbsp; Compare costs</h3><p>A provisional weight × potential loss × preventable share gives a scenario benefit. Only a benefit above cost triggers an alert. Verify local conditions before acting.</p>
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
  all('nav a').forEach(a=>a.setAttribute('aria-current',a.hash===p?'page':'false'));
  $('#date').innerHTML=icon('calendar')+'<span>'+where()+' · </span>'+dateText(night)+icon('down');
  $('#root').innerHTML=p==='#terrain'?terrainPage():p==='#winter'?report():fieldPage();
  all('[data-field]').forEach(b=>b.onclick=()=>selectField(b.dataset.field));
  if(p==='#field'){
    $('#cost').oninput=e=>{cost=+e.target.value;updateCost()};
    $('#low').onclick=()=>{$('#cost').value=cost=200;updateCost()};
    $('#high').onclick=()=>{$('#cost').value=cost=1500;updateCost()};
    $('#why').onclick=$('#edit').onclick=editCosts;
    $('#details').onclick=$('#hourly').onclick=$('#riskInfo').onclick=detail;
    $('#listen').onclick=listen;updateCost();
  }else if(p==='#terrain'){
    destroy=mountTerrain($('#mesh'),grid,field);$('#inspect').onclick=()=>location.hash='field'
  }else{
    $('#electric').onclick=()=>{reportPump=0;render()};
    $('#diesel').onclick=()=>{reportPump=1;render()};
    $('#science').onclick=science;
    all('.cell').forEach(b=>b.onclick=()=>{field=+b.dataset.f;cost=reportPump?1500:200;loss=10000;effect=50;goDay(b.dataset.night)})
  }
}
window.addEventListener('hashchange',()=>{M.close();scrollTo(0,0);render()});
window.speechSynthesis?.getVoices();
render();
if(!minimal.matches){
  const cv=$('#dust'),ctx=cv.getContext('2d'),pts=Array.from({length:66},()=>[Math.random(),Math.random(),Math.random()]),sky=$('.sky');
  let start=0;
  function frame(t){
    requestAnimationFrame(frame);
    if(t-start<44||document.hidden||page()!=='#field')return;
    start=t;
    if(cv.width!==innerWidth||cv.height!==innerHeight){cv.width=innerWidth;cv.height=innerHeight}
    ctx.clearRect(0,0,cv.width,cv.height);
    for(const [x,y,z] of pts){
      ctx.fillStyle='rgba(220,247,255,'+(.1+.28*z+.1*Math.sin(t*.001+x*100))+')';
      ctx.beginPath();ctx.arc(x*cv.width+Math.sin(t/4000+z*100)*10,((y+t*(.000003+z*.000008))%1)*cv.height,.5+z,0,7);ctx.fill()
    }
  }
  requestAnimationFrame(frame);
  window.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')sky.style.translate=(.5-e.clientX/innerWidth)*12+'px '+(.5-e.clientY/innerHeight)*9+'px'});
}
