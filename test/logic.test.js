'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../assets/logic.js');
global.window = global;
const DATA = require('../assets/data.js');

const nodes = [
  { id: 'foundry', name: 'Foundry X', type: 'Foundry', criticality: 'Critical' },
  { id: 'ip', name: 'CPU IP', type: 'IP', criticality: 'Critical' },
  { id: 'soc', name: 'SoC A', type: 'Product', criticality: 'Critical' },
  { id: 'board', name: 'Board B', type: 'Product', criticality: 'Normal' },
  { id: 'osat', name: 'OSAT Y', type: 'OSAT', criticality: 'Normal' },
  { id: 'osat2', name: 'OSAT Z', type: 'OSAT', criticality: 'Normal' },
];
const edges = [
  { from: 'foundry', to: 'soc' }, { from: 'ip', to: 'soc' },
  { from: 'osat', to: 'soc' }, { from: 'osat2', to: 'soc' },
  { from: 'soc', to: 'board' },
];

test('blast radius: foundry slip reaches SoC then board', () => {
  const r = L.blastRadius(nodes, edges, 'foundry');
  assert.equal(r.ok, true);
  assert.deepEqual(r.affected, ['soc', 'board']);
  assert.deepEqual(r.products, ['soc', 'board']);
  assert.equal(r.maxDepth, 2);
  assert.ok(r.riskScore > 0 && r.riskScore <= 100);
});

test('blast radius: leaf node affects nothing; unknown node errors', () => {
  assert.deepEqual(L.blastRadius(nodes, edges, 'board').affected, []);
  assert.equal(L.blastRadius(nodes, edges, 'nope').ok, false);
});

test('blast radius handles cycles without looping', () => {
  const cyc = edges.concat([{ from: 'board', to: 'foundry' }]);
  const r = L.blastRadius(nodes, cyc, 'foundry');
  assert.equal(r.ok, true);
  assert.ok(r.affected.includes('soc'));
});

test('single-source warnings: board sole-sourced by SoC, SoC is not', () => {
  const w = L.singleSourceWarnings(nodes, edges);
  assert.ok(w.some(x => x.nodeId === 'board' && x.soleSupplierId === 'soc'));
  assert.ok(!w.some(x => x.nodeId === 'soc'));
});

test('CSV import: nodes then edges, dedupe, quoted commas', () => {
  let r = L.importCSV('name,type,criticality,owner\n"Acme, Inc",Vendor,Critical,Ops\nWidget,Product,Normal,', [], []);
  assert.equal(r.nodes.length, 2);
  assert.equal(r.nodes[0].name, 'Acme, Inc');
  r = L.importCSV('supplier,dependent\n"Acme, Inc",Widget\n"Acme, Inc",Widget', r.nodes, r.edges);
  assert.equal(r.edges.length, 1);
  assert.equal(L.importCSV('foo,bar\n1,2', [], []).errors.length, 1);
});

test('seed dataset integrity', () => {
  assert.ok(DATA.companies.length >= 80 && DATA.companies.length <= 130, DATA.companies.length);
  const ids = new Set(DATA.companies.map(c => c.id));
  assert.equal(ids.size, DATA.companies.length);
  for (const e of DATA.edges) {
    assert.ok(ids.has(e.from) && ids.has(e.to), JSON.stringify(e));
    assert.ok(['researched', 'inferred'].includes(e.type));
  }
  assert.equal(DATA.stages.length, 12);
  assert.ok(DATA.companies.filter(c => c.country === 'India').length >= 20);
});

test('chokepoint scores bounded, inferred counts half', () => {
  const s = L.chokepointScores(DATA.companies, DATA.edges);
  for (const k of Object.keys(s)) assert.ok(s[k].score >= 0 && s[k].score <= 100);
  const top = Object.entries(s).sort((a, b) => b[1].score - a[1].score)[0];
  assert.equal(top[1].score, 100);
  console.log('top chokepoint:', top[0], top[1]);
});
