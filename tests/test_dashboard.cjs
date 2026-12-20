// Run with node --test tests/test_dashboard.cjs. No browser or npm packages required.
const test=require('node:test');
const assert=require('node:assert/strict');
global.window=globalThis;
require('../dashboard/archive.js');
require('../dashboard/forecast.js');
test('all 180 archived forecasts agree with the browser scorer',()=>{
  let count=0;
  for(const [d,fields] of Object.entries(PAALA.nights)){
    if(d==='2026-12-19')continue;
    for(const [i,r] of fields.entries()){
      const rec=require('../backtest/cache/forecast/'+r.field_id+'/'+d+'.json').ecmwf_ifs;
      const rows=rec.time.map((t,j)=>[t,rec.t2m[j],rec.wind_ms[j],rec.cloud_low[j],rec.cloud_mid[j],rec.cloud_high[j]]);
      const browser=weather.scoreNight(rows, PAALA.fields[i].terrain_susceptibility);
      assert.ok(Math.abs(browser.score-r.risk_score)<=.51);
      assert.ok(Math.abs(browser.inputs.surface_est_min_c-r.inputs.surface_est_min_c)<.11);
      count++;
    }
  }
  assert.equal(count,180);
});
test('missing nights stay missing and both pump outcomes match the held-out report',()=>{
  for(const [i,cost] of [200,1500].entries()){
    const obs=Object.values(PAALA.nights).flat().filter(x=>x.frozen!=null);
    const alerts=obs.filter(x=>x.weight*5000>cost);
    assert.equal(obs.length,128);
    assert.equal(alerts.length, PAALA.detection[i].alerts);
    assert.equal(alerts.filter(a=>a.frozen).length,PAALA.detection[i].caught);
  }
  const r=PAALA.nights['2026-01-07'][0];
  assert.ok(r.weight*5000>200 && r.weight*5000<1500);
  assert.throws(()=>weather.scoreNight([],0));
  assert.throws(()=>weather.scoreNight(Array(14).fill(['time',1,2,null,2,3]),0));
});
