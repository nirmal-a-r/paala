// Direct static-host fallback. Keep constants in sync with engine/config.py.
// This demo supports the two fixed potato fields only.
(function(scope){
  const models=['ecmwf_ifs','gfs_seamless'];
  const vars=['temperature_2m','wind_speed_10m','cloud_cover_low','cloud_cover_mid','cloud_cover_high'];
  const round=(v,p=1)=>Math.round(v*10**p)/10**p;
  const clamp=x=>Math.min(1,Math.max(0,x));
  function scoreNight(row,terrain){
    if(row.length<12||row.some(r=>r.slice(1).some(v=>!Number.isFinite(v))))throw Error('Incomplete night');
    let cloud=0,wind=0,deficit=0,below=0;
    const hours=row.map(([time,a,w,l,m,h])=>{
      const c=Math.max(l,m,h*.5);
      const s=a-(1-c/100)*clamp((4-w)/3)*(3+2*terrain);
      wind+=w;cloud+=c;deficit+=Math.max(0,-1-s);below+=Number(s<=-3);
      return [time,a,round(s),round(w),round(c,0)]
    });
    return {hours,score:round(100*(1-Math.exp(-deficit/8))),inputs:{
      wind_ms:round(wind/row.length),cloud_pct:round(cloud/row.length,0),
      terrain_susceptibility:round(terrain,2),hours_below_threshold:below,
      t2m_min_c:Math.min(...hours.map(r=>r[1])),surface_est_min_c:Math.min(...hours.map(r=>r[2]))}}
  }
  async function getField(f,d,end){
    const params=new URLSearchParams({latitude:f.lat,longitude:f.lon,elevation:Math.round(f.elevation_m),
      timezone:'Asia/Kolkata',wind_speed_unit:'ms',hourly:vars.join(','),models:models.join(','),start_date:d,end_date:end});
    const response=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal:AbortSignal.timeout(14000)});
    if(!response.ok)throw Error('Weather unavailable');
    const {hourly}=await response.json();
    const runs=models.map(model=>{
      const row=hourly.time.flatMap((t,i)=>t>=d+'T18:00'&&t<=end+'T08:00'?[[t.slice(11),...vars.map(k=>hourly[k+'_'+model]?.[i])]]:[]);
      return scoreNight(row,f.terrain_susceptibility)
    });
    const first=runs[0], scores=runs.map(r=>Math.round(r.score));
    return {date:d,field_id:f.field_id,inputs:first.inputs,hours:first.hours,risk_score:scores[0],
      model_range:[Math.min(...scores),Math.max(...scores)],weight:1/(1+Math.exp((60-first.score)/10)),calibrated:false}
  }
  async function getTonight(fields){
    const now=Date.now()+19800000,date=new Date(now).toISOString().slice(0,10),end=new Date(now+86400000).toISOString().slice(0,10);
    return {date,results:await Promise.all(fields.map(f=>getField(f,date,end)))}
  }
  scope.weather={scoreNight,getTonight}
})(globalThis);
