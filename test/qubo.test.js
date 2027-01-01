'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Q = require('../assets/qubo.js');
const C = require('../assets/copilot.js');
const L = require('../assets/logic.js');
global.window = global;
const DATA = require('../assets/data.js');

test('QUBO energy calc: diagonal + upper-triangular interactions', () => {
  const Qm = [[-5, 3, 0], [0, -2, 4], [0, 0, 1]];
  assert.equal(Q.quboEnergy(Qm, [1, 1, 0]), -5 - 2 + 3);
  assert.equal(Q.quboEnergy(Qm, [1, 1, 1]), -5 - 2 + 1 + 3 + 4);
  assert.equal(Q.quboEnergy(Qm, [0, 0, 0]), 0);
});

test('buildQUBO: diagonal = cost - lambda*risk, overlap penalised', () => {
  const m = Q.buildQUBO(Q.DEFAULT_ACTIONS, { lambda: 1, budget: 80 });
  assert.equal(m.Q[0][0], 42 - 38);
  // actions 0 (foundry,wafer) and 3 (foundry,wafer) share 2 tags -> +12
  assert.equal(m.Q[0][3], 12);
  assert.ok(m.Q.every((row, i) => row.every((v, j) => j >= i || v === 0)));
});

test('annealing finds exact optimum on default instance (known optimum check)', () => {
  for (const lambda of [0.5, 1, 2]) {
    const m = Q.buildQUBO(Q.DEFAULT_ACTIONS, { lambda, budget: 80 });
    const exact = Q.bruteForce(m);
    const sol = Q.anneal(m, { seed: 42 });
    assert.equal(sol.energy, exact.energy, 'lambda=' + lambda);
    assert.ok(sol.cost <= 80 + 30, 'budget penalty keeps cost sane');
  }
});

test('known small instance: pick the two cheap wins, skip the trap', () => {
  const actions = [
    { id: 'a', name: 'A', kind: 'Hedge', cost: 5, riskReduction: 20, covers: ['x'] },
    { id: 'b', name: 'B', kind: 'Hedge', cost: 5, riskReduction: 18, covers: ['y'] },
    { id: 'trap', name: 'Trap', kind: 'Hedge', cost: 50, riskReduction: 10, covers: ['x', 'y'] },
  ];
  const m = Q.buildQUBO(actions, { lambda: 1, budget: 100 });
  const sol = Q.anneal(m, { seed: 1 });
  assert.deepEqual(sol.x, [1, 1, 0]);
  assert.deepEqual(Q.bruteForce(m).x, [1, 1, 0]);
});

test('budget penalty: tight budget excludes expensive action', () => {
  const m = Q.buildQUBO(Q.DEFAULT_ACTIONS, { lambda: 3, budget: 20 });
  const sol = Q.bruteForce(m);
  assert.ok(sol.cost <= 35, 'cost ' + sol.cost);
});

test('Pareto: higher lambda never reduces effective risk reduction much', () => {
  const pts = Q.pareto(Q.DEFAULT_ACTIONS, { budget: 120 });
  assert.equal(pts.length, 6);
  assert.ok(pts[pts.length - 1].effectiveRiskReduction >= pts[0].effectiveRiskReduction);
  console.log('pareto', pts.map(p => [p.lambda, p.cost, p.effectiveRiskReduction]));
});

test('exportQUBO shape is quantum-ready JSON', () => {
  const m = Q.buildQUBO(Q.DEFAULT_ACTIONS, { lambda: 1, budget: 80 });
  const out = Q.exportQUBO(m, Q.anneal(m, { seed: 42 }));
  assert.equal(out.format, 'fabgraph-qubo/1');
  assert.equal(out.Q.length, 8);
  assert.equal(out.variables.length, 8);
  assert.match(out.note, /no quantum advantage claimed/i);
  JSON.parse(JSON.stringify(out));
});

test('exact branch-and-bound matches brute force on random instances', () => {
  let s = 7;
  const rng = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const tags = ['foundry', 'osat', 'ip', 'eda', 'wafer', 'substrate'];
  for (const n of [10, 14, 16]) {
    const actions = Array.from({ length: n }, (_, i) => ({
      id: 'a' + i, name: 'A' + i, kind: 'Hedge',
      cost: 5 + Math.floor(rng() * 56), riskReduction: 5 + Math.floor(rng() * 36),
      covers: [tags[Math.floor(rng() * 6)], tags[Math.floor(rng() * 6)]],
    }));
    for (const lambda of [0.7, 1.5]) {
      const m = Q.buildQUBO(actions, { lambda, budget: 10 * n });
      const ex = Q.exact(m), bf = Q.bruteForce(m);
      assert.equal(ex.energy, bf.energy, `n=${n} lambda=${lambda}`);
      assert.ok(ex.nodesVisited < Math.pow(2, n), 'B&B prunes: ' + ex.nodesVisited);
      assert.equal(Q.anneal(m, { seed: 42 }).energy, ex.energy, 'annealer optimal n=' + n);
    }
  }
});

test('annealer at n=200 is a verified local optimum, fast', () => {
  let s = 99;
  const rng = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const tags = ['foundry', 'osat', 'ip', 'eda', 'wafer', 'substrate', 'logistics', 'packaging'];
  const actions = Array.from({ length: 200 }, (_, i) => ({
    id: 'a' + i, name: 'A' + i, kind: 'Hedge',
    cost: 5 + Math.floor(rng() * 56), riskReduction: 5 + Math.floor(rng() * 36),
    covers: [tags[Math.floor(rng() * 8)], tags[Math.floor(rng() * 8)]],
  }));
  const m = Q.buildQUBO(actions, { lambda: 1, budget: 2000 });
  const t0 = Date.now();
  const sol = Q.anneal(m, { seed: 42 });
  assert.ok(Date.now() - t0 < 5000, 'n=200 anneal under 5s');
  for (let i = 0; i < 200; i++) { // no single flip improves (descent polish)
    const y = sol.x.slice(); y[i] ^= 1;
    assert.ok(Q.energy(m, y) >= sol.energy - 1e-9, 'flip ' + i + ' improves');
  }
});

test('copilot extract: entities, edges, honest method label', () => {
  const r = C.extract('TSMC -> EdgeVision SoC\nEdgeVision SoC depends on OSAT A (packaging)\nCadence licence', DATA.companies);
  assert.ok(r.matched.includes('TSMC'));
  assert.ok(r.edges.length >= 2);
  assert.match(r.method, /rule-based demo/);
});

test('copilot answer: blast radius + single-source in plain English', () => {
  const r = C.extract('TSMC -> EdgeVision SoC\nEdgeVision SoC -> Camera module', DATA.companies);
  const a = C.answer('What breaks if TSMC slips?', r.nodes, r.edges, L);
  assert.match(a, /risk \d+\/100/);
  assert.match(a, /EdgeVision SoC/);
  assert.match(C.answer('show single-source risks', r.nodes, r.edges, L), /Single-source/);
});

test('radar: simulated events propagate over public graph', () => {
  for (const ev of C.RADAR_EVENTS) {
    assert.equal(ev.simulated, true);
    assert.match(ev.title, /SIMULATED/);
    const r = C.propagate(ev, DATA.companies, DATA.edges, L);
    assert.ok(r.affectedCount >= 0);
    console.log(ev.id, 'downstream', r.affectedCount);
  }
  const tsmc = C.propagate(C.RADAR_EVENTS[0], DATA.companies, DATA.edges, L);
  assert.ok(tsmc.affectedCount > 0, 'TSMC event must hit downstream companies');
});
