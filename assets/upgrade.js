'use strict';
/* FabGraph upgrade UI: AI copilot demo, disruption radar, QUBO optimiser. */
(function () {
  var DATA = window.FABGRAPH_DATA, L = window.FabGraphLogic,
      Q = window.FabGraphQUBO, C = window.FabGraphCopilot;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- AI copilot demo ---------- */
  var copilotGraph = null;
  var SAMPLE = 'EdgeVision SoC depends on Foundry wafer slot (N7)\n' +
    'TSMC -> EdgeVision SoC\nArm -> EdgeVision SoC\n' +
    'OSAT A (packaging) -> EdgeVision SoC\nSubstrate vendor -> OSAT A (packaging)\n' +
    'EdgeVision SoC -> Camera module\nCadence EDA licence server';
  if ($('copilot-sample')) $('copilot-sample').addEventListener('click', function () {
    $('copilot-input').value = SAMPLE;
  });
  if ($('copilot-extract')) $('copilot-extract').addEventListener('click', function () {
    var r = C.extract($('copilot-input').value, DATA.companies);
    copilotGraph = r;
    $('copilot-result').innerHTML =
      '<p><strong>' + r.nodes.length + ' node(s), ' + r.edges.length + ' edge(s) extracted.</strong> ' +
      'Matched to dataset: ' + (r.matched.map(esc).join(', ') || 'none') + ' (' + r.confidence + '% of nodes matched — unmatched nodes need your review).<br>' +
      '<span class="fineprint">' + esc(r.method) + '. Review before acting.</span></p>' +
      '<ul>' + r.nodes.map(function (n) {
        return '<li>' + esc(n.name) + ' <span class="type">(' + esc(n.type) + ')</span></li>';
      }).join('') + '</ul>' +
      (r.edges.length ? '<button id="copilot-to-private" class="btn small" type="button">Add edges to Private Graph above</button>' : '');
    var btn = $('copilot-to-private');
    if (btn) btn.addEventListener('click', function () {
      var nameOf = function (id) { var n = r.nodes.find(function (x) { return x.id === id; }); return n ? n.name : id; };
      $('csv-input').value = 'supplier,dependent\n' + r.edges.map(function (e) {
        return '"' + nameOf(e.from).replace(/"/g, '""') + '","' + nameOf(e.to).replace(/"/g, '""') + '"';
      }).join('\n');
      $('csv-import').click();
      document.getElementById('private').scrollIntoView({ behavior: 'smooth' });
    });
  });
  if ($('copilot-ask')) $('copilot-ask').addEventListener('click', function () {
    var g = copilotGraph;
    if (!g) { $('copilot-answer').innerHTML = '<div class="warn">Extract a graph first (or load the sample).</div>'; return; }
    $('copilot-answer').innerHTML = '<div class="ok-note">' +
      esc(C.answer($('copilot-question').value, g.nodes, g.edges, L)) + '</div>';
  });

  /* ---------- Disruption radar (simulated) ---------- */
  var radarEl = $('radar-feed');
  if (radarEl) {
    radarEl.innerHTML = C.RADAR_EVENTS.map(function (ev) {
      return '<article class="radar-card"><span class="crit ' +
        (ev.severity === 'Critical' ? 'Critical' : ev.severity === 'High' ? 'High' : 'Normal') + '">' +
        esc(ev.severity) + '</span> <strong>' + esc(ev.title) + '</strong>' +
        '<p>' + esc(ev.detail) + '</p>' +
        '<button class="btn small" type="button" data-radar="' + ev.id + '">See blast radius</button> ' +
        '<button class="btn small primary" type="button" data-reopt="' + ev.id + '">Re-optimise mitigations (QUBO)</button>' +
        '<div id="radar-out-' + ev.id + '" aria-live="polite"></div></article>';
    }).join('');
    radarEl.addEventListener('click', function (ev) {
      var id = ev.target.dataset && (ev.target.dataset.radar || ev.target.dataset.reopt);
      if (!id) return;
      var event = C.RADAR_EVENTS.find(function (e) { return e.id === id; });
      if (ev.target.dataset.radar) {
        var r = C.propagate(event, DATA.companies, DATA.edges, L);
        $('radar-out-' + id).innerHTML = '<p><strong>' + r.affectedCount +
          ' tracked companies downstream</strong> in the public graph' +
          (r.affectedNames.length ? ': ' + r.affectedNames.map(esc).join(', ') +
            (r.affectedCount > r.affectedNames.length ? '…' : '') : '') +
          '.</p><p><strong>' + r.indiaAffectedCount + ' in India</strong>' +
          (r.indiaAffectedNames.length ? ': ' + r.indiaAffectedNames.map(esc).join(', ') : '') +
          '.</p><p class="fineprint">Propagation over seed dataset; ' + r.inferredSharePct +
          '% of the propagation edges are inferred (hypotheses), the rest researched. Simulated event — not news.</p>';
        highlightPublic(r.affectedIds.concat(event.companyIds));
      } else {
        runQUBO(event.quboBoost);
        document.getElementById('qubo').scrollIntoView({ behavior: 'smooth' });
      }
    });
  }
  function highlightPublic(ids) {
    var keep = {}; ids.forEach(function (i) { keep[i] = 1; });
    Array.prototype.forEach.call(document.querySelectorAll('#graph .node'), function (el) {
      el.classList.toggle('dim', !keep[el.dataset.id]);
    });
    var st = $('graph-status');
    if (st) st.textContent = 'Radar: ' + ids.length + ' companies highlighted in Graph Explorer.';
  }

  /* ---------- QUBO optimiser ---------- */
  var lastModel = null, lastSolution = null;
  function runQUBO(boostIds) {
    var lambda = parseFloat($('qubo-lambda').value) || 1;
    var budget = parseFloat($('qubo-budget').value) || 80;
    var actions = Q.DEFAULT_ACTIONS.map(function (a) {
      var copy = Object.assign({}, a);
      if (boostIds && boostIds.indexOf(a.id) !== -1) copy.riskReduction = Math.round(a.riskReduction * 1.5);
      return copy;
    });
    lastModel = Q.buildQUBO(actions, { lambda: lambda, budget: budget });
    lastSolution = Q.anneal(lastModel, { seed: 42 });
    var exact = Q.bruteForce(lastModel);
    var verified = Math.abs(exact.energy - lastSolution.energy) < 1e-6;
    $('qubo-result').innerHTML =
      (boostIds ? '<p class="fineprint">Re-optimised for radar event: boosted actions ' +
        boostIds.map(esc).join(', ') + ' (risk-reduction ×1.5).</p>' : '') +
      '<p><strong>Chosen mitigation set</strong> (simulated annealing, classical):</p><ul>' +
      (lastSolution.chosen.map(function (a) {
        return '<li>' + esc(a.name) + ' — ₹' + a.cost + ' lakh, −' + a.riskReduction + ' risk pts. ' +
          '<span class="fineprint">' + esc(a.detail) + '</span></li>';
      }).join('') || '<li>None — at this λ, doing nothing is optimal.</li>') + '</ul>' +
      '<p>Total cost <strong>₹' + lastSolution.cost + ' lakh</strong> (budget ₹' + budget + ' lakh) · ' +
      'effective risk reduction <strong>' + lastSolution.effectiveRiskReduction + ' pts</strong> ' +
      '(overlap double-counting removed) · energy ' + lastSolution.energy + ' · ' +
      (verified ? '<span class="ok-note" style="display:inline;padding:.1rem .5rem">✓ matches exact brute-force optimum for this instance</span>'
                : 'exact optimum energy ' + exact.energy) + '</p>' +
      '<p class="fineprint">Convergence (best energy by step): ' + lastSolution.history.join(' → ') + '</p>';
    renderMatrix(lastModel);
    renderPareto(actions, budget);
    $('qubo-export').disabled = false;
  }
  function renderMatrix(model) {
    var max = 0;
    model.Q.forEach(function (row) { row.forEach(function (v) { max = Math.max(max, Math.abs(v)); }); });
    var head = '<tr><th></th>' + model.actions.map(function (a, i) {
      return '<th title="' + esc(a.name) + '">x' + i + '</th>'; }).join('') + '</tr>';
    var rows = model.Q.map(function (row, i) {
      return '<tr><th title="' + esc(model.actions[i].name) + '">x' + i + '</th>' + row.map(function (v, j) {
        if (j < i) return '<td class="q-empty"></td>';
        var t = max ? Math.abs(v) / max : 0;
        var bg = v < 0 ? 'rgba(13,148,136,' + (0.12 + 0.55 * t) + ')'
               : v > 0 ? 'rgba(225,29,72,' + (0.10 + 0.55 * t) + ')' : '#f4f7fc';
        return '<td style="background:' + bg + '" title="Q[' + i + '][' + j + '] = ' + v + '">' +
          (v === 0 ? '·' : v.toFixed(0)) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    $('qubo-matrix').innerHTML = '<table class="qubo-table">' + head + rows + '</table>' +
      '<p class="fineprint">Q matrix (upper-triangular). Diagonal teal = net benefit of acting; ' +
      'off-diagonal rose = overlap penalty when two actions cover the same dependency. ' +
      'Variables: ' + model.actions.map(function (a, i) { return 'x' + i + ' = ' + esc(a.name); }).join('; ') + '.</p>';
  }
  function renderPareto(actions, budget) {
    var pts = Q.pareto(actions, { budget: budget });
    var maxC = Math.max.apply(null, pts.map(function (p) { return p.cost; }).concat([1]));
    var maxR = Math.max.apply(null, pts.map(function (p) { return p.effectiveRiskReduction; }).concat([1]));
    $('qubo-pareto').innerHTML = '<h3>Cost vs risk-reduction (vary λ)</h3>' + pts.map(function (p) {
      return '<div class="pareto-row"><span>λ=' + p.lambda + '</span>' +
        '<span class="pareto-bar"><i style="width:' + Math.round(100 * p.cost / maxC) + '%"></i></span>' +
        '<span>₹' + p.cost + ' lakh → −' + p.effectiveRiskReduction + ' pts</span></div>';
    }).join('') + '<p class="fineprint">Higher λ = pay more to buy risk down. The frontier is the decision; ' +
      'the optimiser finds each point. Max risk reduction in set: ' + maxR + ' pts.</p>';
  }
  if ($('qubo-run')) $('qubo-run').addEventListener('click', function () { runQUBO(null); });
  if ($('qubo-export')) $('qubo-export').addEventListener('click', function () {
    if (!lastModel) return;
    var blob = new Blob([JSON.stringify(Q.exportQUBO(lastModel, lastSolution), null, 2)],
      { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'fabgraph-qubo.json'; a.click();
    URL.revokeObjectURL(a.href);
  });
  if ($('qubo-run')) runQUBO(null); // show a solved instance on load
})();
