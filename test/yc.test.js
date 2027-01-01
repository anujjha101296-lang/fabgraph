const assert = require('assert');
const yc = require('../assets/yc.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
t('tour is 90 seconds', () => assert.strictEqual(yc.TOUR.reduce((a, s) => a + s.secs, 0), 90));
t('metrics honest zeros', () => {
  const rev = yc.METRICS.find(m => m.label === 'Revenue');
  assert.strictEqual(rev.now, 0);
  assert.ok(yc.METRICS.every(m => m.target > 0));
});
t('roi payback case', () => {
  const r = yc.roi({ revenueAtRiskLakh: 500, disruptionProbPct: 20, delayWeeks: 8, riskReductionPct: 40 });
  assert.ok(r.expectedLossLakh > 0 && r.avoidedLakh > r.pilotCostLakh && r.payback);
});
t('roi honest no-payback case', () => {
  const r = yc.roi({ revenueAtRiskLakh: 10, disruptionProbPct: 5, delayWeeks: 1, riskReductionPct: 10 });
  assert.strictEqual(r.payback, false);
});
t('roi clamps inputs', () => {
  const r = yc.roi({ revenueAtRiskLakh: -5, disruptionProbPct: 500, delayWeeks: 999, riskReductionPct: 500 });
  assert.strictEqual(r.expectedLossLakh, 0);
});
t('provenance stats', () => {
  const s = yc.provenanceStats({ edges: [{ type: 'researched' }, { type: 'inferred' }, { type: 'inferred' }] });
  assert.deepStrictEqual(s, { total: 3, researched: 1, inferred: 2, researchedPct: 33 });
});
console.log(n + ' yc tests pass');
