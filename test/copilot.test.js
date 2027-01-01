'use strict';
const test=require('node:test'), assert=require('node:assert');
global.window={}; require('../assets/data.js');
const C=require('../assets/copilot.js'), L=require('../assets/logic.js');
const data=window.FABGRAPH_DATA;
test('alias dedupe: Cadence == Cadence Design Systems, one node',()=>{
  const r=C.extract('Cadence -> MySoC\nCadence Design Systems -> MySoC',data.companies);
  assert.strictEqual(r.nodes.filter(n=>/cadence/i.test(n.name)).length,1);
  assert.strictEqual(r.edges.length,1);
});
test('criticality is per-line, not global',()=>{
  const r=C.extract('TSMC -> MySoC (critical, single-source)\nArm -> MySoC',data.companies);
  const t=r.nodes.find(n=>n.name==='TSMC'), a=r.nodes.find(n=>n.name==='Arm');
  assert.strictEqual(t.criticality,'High'); assert.strictEqual(a.criticality,'Normal');
});
test('confidence = matched share of nodes',()=>{
  const r=C.extract('TSMC -> MySoC',data.companies);
  assert.ok(r.confidence>0 && r.confidence<100);
});
test('radar propagate: india count + inferred share present',()=>{
  const ev=C.RADAR_EVENTS[0]; const r=C.propagate(ev,data.companies,data.edges,L);
  assert.ok(r.affectedCount>0); assert.ok(r.indiaAffectedCount>=0);
  assert.ok(r.inferredSharePct>=0 && r.inferredSharePct<=100);
  assert.ok(r.affectedNames.length<=12);
});
test('dataset: sourced edges have source+note+checked, no dangling',()=>{
  const ids=new Set(data.companies.map(c=>c.id));
  data.edges.forEach(e=>{assert.ok(ids.has(e.from)&&ids.has(e.to),e.from+'->'+e.to);
    if(e.source){assert.ok(e.note&&e.checked,e.from+'->'+e.to+' missing note/checked');}});
  assert.ok(data.edges.filter(e=>e.source).length>=11);
  assert.ok(data.companies.find(c=>c.id==='bharatsemi'));
});
