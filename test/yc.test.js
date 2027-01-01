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
  const s = yc.provenanceStats({ edges: [{ type: 'researched', source: 'https://example.com' }, { type: 'researched' }, { type: 'inferred' }] });
  assert.deepStrictEqual(s, { total: 3, researched: 2, inferred: 1, sourced: 1, sourcedPctOfResearched: 50, researchedPct: 67 });
});
console.log(n + ' yc tests pass');
