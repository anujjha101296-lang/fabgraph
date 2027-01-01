/* FabGraph YC-readiness: metrics, demo tour, provenance, ROI, one-pager. Pure logic exported for Node tests. */
(function () {
  'use strict';

  var METRICS = [
    { label: 'Companies mapped', now: 106, target: 500, note: '30 India-first' },
    { label: 'Dependency edges', now: 344, target: 2000, note: '67 researched / 277 inferred; 36 edges carry a named source' },
    { label: 'Customer interviews', now: 0, target: 10, note: 'outreach sent 1 Jan: 3 LinkedIn + 5 emails, 0 replies yet (2 auto-replies)' },
    { label: 'Paid pilots', now: 0, target: 3, note: '₹1,49,999 / $4,999, 3 weeks' },
    { label: 'Revenue', now: 0, target: 449997, note: '₹ — honest zero, no traction claimed', money: true },
    { label: 'LOIs / design partners', now: 0, target: 2, note: 'post-interview goal' }
  ];

  var TOUR = [
    { target: '#map', title: '1 · The free public map', text: '106 companies, 12 stages, India-first. This is the top of funnel — and the part anyone can copy.', secs: 15 },
    { target: '#private', title: '2 · Your private graph', text: 'The paid wedge: your products, IP, tools, foundry, OSAT. No public map can show this.', secs: 20 },
    { target: '#radar', title: '3 · Disruption radar', text: 'An event propagates through the graph to exactly the products it hits. Simulated feed, labelled.', secs: 15 },
    { target: '#qubo', title: '4 · QUBO optimiser', text: 'Mitigation choice is multivariate combinatorial optimisation. QUBO formulation, classical solver today, quantum-ready export.', secs: 25 },
    { target: '#pilot', title: '5 · The pilot', text: '3 weeks, fixed price, blast-radius report + optimised mitigation set. Interview first if you prefer.', secs: 15 }
  ];

  function roi(input) {
    var revenueAtRisk = Math.max(0, +input.revenueAtRiskLakh || 0); // ₹ lakh / year exposed
    var prob = Math.min(100, Math.max(0, +input.disruptionProbPct || 0)) / 100;
    var weeks = Math.max(0, +input.delayWeeks || 0);
    var pilotCost = Math.max(0, input.pilotCostLakh == null ? 1.49999 : +input.pilotCostLakh);
    var riskReduction = Math.min(90, Math.max(0, input.riskReductionPct == null ? 40 : +input.riskReductionPct)) / 100;
    var expectedLoss = revenueAtRisk * prob * Math.min(1, weeks / 52 * 4); // delay-weighted exposure, capped
    var avoided = expectedLoss * riskReduction;
    var net = avoided - pilotCost;
    return {
      expectedLossLakh: +expectedLoss.toFixed(2),
      avoidedLakh: +avoided.toFixed(2),
      pilotCostLakh: +pilotCost.toFixed(2),
      netLakh: +net.toFixed(2),
      multiple: pilotCost > 0 ? +(avoided / pilotCost).toFixed(1) : 0,
      payback: avoided > pilotCost
    };
  }

  function provenanceStats(data) {
    var edges = (data && data.edges) || [];
    var researched = edges.filter(function (e) { return e.type === 'researched'; }).length;
    var sourced = edges.filter(function (e) { return !!e.source; }).length;
    return { total: edges.length, researched: researched, inferred: edges.length - researched, sourced: sourced,
      sourcedPctOfResearched: researched ? Math.round(100 * sourced / researched) : 0,
      researchedPct: edges.length ? Math.round(100 * researched / edges.length) : 0 };
  }

  var api = { METRICS: METRICS, TOUR: TOUR, roi: roi, provenanceStats: provenanceStats };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  function el(id) { return document.getElementById(id); }
  function fmt(n, money) { return (money ? '₹' : '') + n.toLocaleString('en-IN'); }

  // Metrics dashboard
  var grid = el('metrics-grid');
  if (grid) {
    grid.innerHTML = METRICS.map(function (m) {
      var pct = m.target ? Math.min(100, Math.round(100 * m.now / m.target)) : 0;
      return '<div class="metric-card"><p class="metric-label">' + m.label + '</p>' +
        '<p class="metric-now">' + fmt(m.now, m.money) + ' <span>/ ' + fmt(m.target, m.money) + ' target</span></p>' +
        '<div class="metric-bar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="' + m.label + ' progress"><i style="width:' + pct + '%"></i></div>' +
        '<p class="fineprint">' + pct + '% · ' + m.note + '</p></div>';
    }).join('');
  }

  // Provenance badges
  var prov = el('provenance-badges');
  if (prov && window.FABGRAPH_DATA) {
    var s = provenanceStats(window.FABGRAPH_DATA);
    prov.innerHTML =
      '<span class="badge researched">● Researched edge — ' + s.researched + ' (' + s.researchedPct + '%)</span>' +
      '<span class="badge inferred">○ Inferred edge — ' + s.inferred + ' (segment reasoning, counts half)</span>' +
      '<span class="badge seed">\u00a7 Source on file — ' + s.sourced + ' of ' + s.researched + ' researched (' + s.sourcedPctOfResearched + '%), backfill continuing</span>' +
      '<span class="badge seed">Seed dataset · no invented financials · corrections with source welcome</span>';
  }

  // ROI calculator
  function runRoi() {
    var out = el('roi-result'); if (!out) return;
    var r = roi({
      revenueAtRiskLakh: el('roi-revenue').value,
      disruptionProbPct: el('roi-prob').value,
      delayWeeks: el('roi-weeks').value,
      riskReductionPct: el('roi-reduction').value
    });
    out.innerHTML = '<p>Expected annual loss exposure: <strong>₹' + r.expectedLossLakh + ' lakh</strong></p>' +
      '<p>Avoided by mitigations: <strong>₹' + r.avoidedLakh + ' lakh</strong> vs pilot ₹' + r.pilotCostLakh + ' lakh</p>' +
      '<p class="' + (r.payback ? 'ok-note' : 'warn-note') + '">' +
      (r.payback ? 'Pilot pays back ~' + r.multiple + '× in expected avoided loss (net ₹' + r.netLakh + ' lakh).'
                 : 'At these inputs the pilot does not pay back on expected loss alone — lower exposure or higher risk-reduction needed. Honest answer, no sales spin.') +
      '</p><p class="fineprint">Illustrative model, your inputs. Delay-weighted exposure capped at annual revenue at risk.</p>';
  }
  ['roi-revenue', 'roi-prob', 'roi-weeks', 'roi-reduction'].forEach(function (id) {
    var n = el(id); if (n) n.addEventListener('input', runRoi);
  });
  runRoi();

  // Guided 90-second demo tour
  var tourIdx = -1, tourTimer = null;
  function tourStep(i) {
    var box = el('tour-box'); if (!box) return;
    if (i >= TOUR.length) { box.innerHTML = '<strong>Tour complete (90s).</strong> Next: <a href="#pilot">pilot or 25-min interview</a>.'; tourIdx = -1; return; }
    tourIdx = i;
    var step = TOUR[i];
    var target = document.querySelector(step.target);
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    box.innerHTML = '<strong>' + step.title + '</strong> — ' + step.text +
      ' <span class="fineprint">(' + step.secs + 's · step ' + (i + 1) + '/' + TOUR.length + ')</span>' +
      ' <button class="btn small" id="tour-next" type="button">' + (i === TOUR.length - 1 ? 'Finish' : 'Next') + '</button>' +
      ' <button class="btn small ghost" id="tour-stop" type="button">Stop</button>';
    el('tour-next').addEventListener('click', function () { clearTimeout(tourTimer); tourStep(i + 1); });
    el('tour-stop').addEventListener('click', function () { clearTimeout(tourTimer); box.innerHTML = 'Tour stopped. <button class="btn small" id="tour-restart" type="button">Restart 90s tour</button>'; bindStart('tour-restart'); });
    clearTimeout(tourTimer);
    tourTimer = setTimeout(function () { tourStep(i + 1); }, step.secs * 1000);
  }
  function bindStart(id) { var b = el(id); if (b) b.addEventListener('click', function () { tourStep(0); }); }
  bindStart('tour-start');
})();
