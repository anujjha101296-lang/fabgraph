'use strict';
/* FabGraph vNext — public map, graph explorer, private dependency graph. */
(function () {
  var DATA = window.FABGRAPH_DATA, L = window.FabGraphLogic;
  var companies = DATA.companies, edges = DATA.edges;
  var byId = {}; companies.forEach(function (c) { byId[c.id] = c; });
  var scores = L.chokepointScores(companies, edges);
  var STAGE_COLORS = ['#78716c','#a16207','#d97706','#7c3aed','#9333ea','#2563eb',
                      '#0891b2','#0d9488','#db2777','#e11d48','#64748b','#16a34a'];
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }

  /* ---------- hero stats ---------- */
  var india = companies.filter(function (c) { return c.country === 'India'; }).length;
  var researched = edges.filter(function (e) { return e.type === 'researched'; }).length;
  $('hero-companies').textContent = companies.length;
  $('hero-stats').innerHTML =
    stat(companies.length, 'companies mapped') + stat(india, 'India companies (India-first)') +
    stat(edges.length, 'dependency edges') + stat(researched + ' / ' + (edges.length - researched),
    'researched / inferred edges — labelled, never blended');
  function stat(n, label) { return '<div class="stat"><b>' + esc(n) + '</b><span>' + esc(label) + '</span></div>'; }
  $('provenance').textContent = DATA.provenance;

  /* ---------- public map ---------- */
  var stageSel = $('stage-filter'), countrySel = $('country-filter');
  DATA.stages.forEach(function (s, i) {
    var o = document.createElement('option'); o.value = i + 1; o.textContent = (i + 1) + '. ' + s; stageSel.appendChild(o);
  });
  Array.from(new Set(companies.map(function (c) { return c.country; }))).sort().forEach(function (co) {
    var o = document.createElement('option'); o.value = co; o.textContent = co; countrySel.appendChild(o);
  });

  var selectedId = null;
  function renderGrid() {
    var q = $('search').value.trim().toLowerCase();
    var stage = stageSel.value, country = countrySel.value, sort = $('sort').value;
    var list = companies.filter(function (c) {
      return (!stage || c.stage === +stage) && (!country || c.country === country) &&
        (!q || (c.name + ' ' + c.focus + ' ' + c.country + ' ' + c.stageName).toLowerCase().includes(q));
    });
    list.sort(function (a, b) {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'stage') return a.stage - b.stage || a.name.localeCompare(b.name);
      return scores[b.id].score - scores[a.id].score || a.name.localeCompare(b.name);
    });
    $('result-count').textContent = list.length + ' of ' + companies.length + ' companies';
    $('company-grid').innerHTML = list.map(function (c) {
      var s = scores[c.id];
      return '<button type="button" class="card' + (c.id === selectedId ? ' selected' : '') +
        '" data-id="' + c.id + '" style="border-left-color:' + STAGE_COLORS[c.stage - 1] + '">' +
        '<h3>' + esc(c.name) + '</h3>' +
        '<div class="meta">' + esc(c.stageName) + ' · ' + esc(c.country) + ' · ' + esc(c.position) + '</div>' +
        '<p class="focus">' + esc(c.focus) + '</p>' +
        '<div class="scorebar"><i style="width:' + s.score + '%"></i></div>' +
        '<span class="scorelabel">Chokepoint ' + s.score + '/100 · ' + s.dependents + ' documented dependents</span></button>';
    }).join('') || '<p>No companies match. Try clearing a filter.</p>';
    Array.prototype.forEach.call(document.querySelectorAll('.card'), function (el) {
      el.addEventListener('click', function () { selectCompany(el.dataset.id, true); });
    });
  }

  function chip(edge, otherId) {
    var title = edge.type + ' edge' + (edge.note ? ': ' + edge.note : '') +
      (edge.checked ? ' (checked ' + edge.checked + ')' : '');
    return '<button type="button" class="chip ' + edge.type + '" data-id="' + otherId +
      '" title="' + esc(title) + '">' + esc(byId[otherId].name) +
      (edge.type === 'inferred' ? ' ~' : '') + (edge.source ? ' §' : '') + '</button>';
  }
  function sourceList(id, n) {
    var rows = n.suppliers.concat(n.customers).filter(function (e) { return e.source; });
    if (!rows.length) return '';
    return '<h4>Sources (§)</h4><ul class="fineprint">' + rows.map(function (e) {
      return '<li>' + esc(byId[e.from].name) + ' → ' + esc(byId[e.to].name) + ' (' + e.type +
        (e.checked ? ', checked ' + e.checked : '') + '): ' + esc(e.note || '') +
        ' <a href="' + esc(e.source) + '" target="_blank" rel="noopener">source</a></li>';
    }).join('') + '</ul>';
  }
  function selectCompany(id, scrollDetail) {
    selectedId = id;
    var c = byId[id], n = L.neighbours(id, edges), s = scores[id];
    $('detail').innerHTML =
      '<h3>' + esc(c.name) + '</h3>' +
      '<div class="meta" style="color:var(--muted);font-size:.88rem">' + esc(c.stageName) +
      ' (stage ' + c.stage + ' of 12) · ' + esc(c.country) + ' · ' + esc(c.position) + '</div>' +
      '<p>' + esc(c.focus) + '</p>' +
      '<div class="scorebar"><i style="width:' + s.score + '%"></i></div>' +
      '<span class="scorelabel">Chokepoint ' + s.score + '/100 — ' + s.dependents +
      ' documented dependents in this dataset (inferred edges count half). ' +
      'This reflects documentation depth, not proven real-world criticality.</span>' +
      '<h4>Depends on (' + n.suppliers.length + ')</h4>' +
      (n.suppliers.map(function (e) { return chip(e, e.from); }).join('') || '<span class="fineprint">None tracked yet.</span>') +
      '<h4>Depended on by (' + n.customers.length + ')</h4>' +
      (n.customers.map(function (e) { return chip(e, e.to); }).join('') || '<span class="fineprint">None tracked yet.</span>') +
      '<p class="fineprint">~ = inferred (segment-typical) edge: a hypothesis to confirm, not a verified contract. § = source on file, listed below.</p>' +
      sourceList(id, n) +
      '<a class="btn small" href="#explorer">See in graph explorer</a>';
    Array.prototype.forEach.call($('detail').querySelectorAll('.chip'), function (el) {
      el.addEventListener('click', function () { selectCompany(el.dataset.id, false); renderGrid(); });
    });
    renderGrid(); highlightGraph(id);
    if (scrollDetail && window.innerWidth < 900) $('detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  ['search', 'stage-filter', 'country-filter', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', renderGrid);
  });

  /* ---------- graph explorer (layered SVG) ---------- */
  var COL_W = 150, ROW_H = 34, TOP = 44;
  var byStage = {};
  companies.forEach(function (c) { (byStage[c.stage] = byStage[c.stage] || []).push(c); });
  var maxRows = Math.max.apply(null, Object.values(byStage).map(function (a) { return a.length; }));
  var W = COL_W * 12 + 30, H = TOP + maxRows * ROW_H + 20, pos = {};
  var svg = $('graph');
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  svg.setAttribute('height', H);
  var parts = [];
  DATA.stages.forEach(function (s, i) {
    var x = 20 + i * COL_W;
    parts.push('<text class="stage-label" x="' + x + '" y="20">' + (i + 1) + '. ' + esc(s) + '</text>');
    (byStage[i + 1] || []).slice().sort(function (a, b) { return scores[b.id].score - scores[a.id].score; })
      .forEach(function (c, r) { pos[c.id] = { x: x + 8, y: TOP + r * ROW_H + 12 }; });
  });
  edges.forEach(function (e) {
    var a = pos[e.from], b = pos[e.to];
    if (!a || !b) return;
    parts.push('<line class="edge ' + e.type + '" data-from="' + e.from + '" data-to="' + e.to +
      '" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>');
  });
  companies.forEach(function (c) {
    var p = pos[c.id], r = 5 + scores[c.id].score / 14;
    parts.push('<g class="node" data-id="' + c.id + '" tabindex="0" role="button" aria-label="' + esc(c.name) + '">' +
      '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + r.toFixed(1) + '" fill="' + STAGE_COLORS[c.stage - 1] + '"/>' +
      '<text x="' + (p.x + r + 4) + '" y="' + (p.y + 3.5) + '">' + esc(c.name.length > 24 ? c.name.slice(0, 23) + '…' : c.name) + '</text></g>');
  });
  svg.innerHTML = parts.join('');
  Array.prototype.forEach.call(svg.querySelectorAll('.node'), function (el) {
    el.addEventListener('click', function () { selectCompany(el.dataset.id, false); });
  });

  function highlightGraph(id) {
    if (!id) {
      Array.prototype.forEach.call(svg.querySelectorAll('.edge,.node'), function (el) {
        el.classList.remove('dim', 'hl-up', 'hl-down');
      });
      $('graph-status').textContent = '';
      return;
    }
    var keep = {}; keep[id] = 1;
    Array.prototype.forEach.call(svg.querySelectorAll('.edge'), function (el) {
      el.classList.remove('hl-up', 'hl-down', 'dim');
      if (el.dataset.to === id) { el.classList.add('hl-up'); keep[el.dataset.from] = 1; }
      else if (el.dataset.from === id) { el.classList.add('hl-down'); keep[el.dataset.to] = 1; }
      else el.classList.add('dim');
    });
    Array.prototype.forEach.call(svg.querySelectorAll('.node'), function (el) {
      el.classList.toggle('dim', !keep[el.dataset.id]);
    });
    var n = L.neighbours(id, edges);
    $('graph-status').textContent = byId[id].name + ': ' + n.suppliers.length + ' suppliers, ' +
      n.customers.length + ' customers highlighted.';
  }
  $('graph-reset').addEventListener('click', function () { highlightGraph(null); $('graph-search').value = ''; });
  $('graph-search').addEventListener('input', function () {
    var q = this.value.trim().toLowerCase();
    if (!q) { highlightGraph(null); return; }
    var hit = companies.find(function (c) { return c.name.toLowerCase().includes(q); });
    if (hit) { selectedId = hit.id; highlightGraph(hit.id); }
  });

  /* ---------- private dependency graph ---------- */
  var DEMO = {
    nodes: [
      { id: 'tsmc-n7', name: 'Foundry wafer slot (N7)', type: 'Foundry', criticality: 'Critical', owner: 'Ops' },
      { id: 'arm-ip', name: 'CPU IP licence', type: 'IP', criticality: 'Critical', owner: 'Design' },
      { id: 'eda', name: 'EDA licence server', type: 'EDA Tool', criticality: 'High', owner: 'IT' },
      { id: 'osat-a', name: 'OSAT A (packaging)', type: 'OSAT', criticality: 'High', owner: 'Ops' },
      { id: 'substrate', name: 'Substrate vendor', type: 'Vendor', criticality: 'High', owner: 'Procurement' },
      { id: 'soc', name: 'EdgeVision SoC', type: 'Product', criticality: 'Critical', owner: 'Product' },
      { id: 'module', name: 'Camera module', type: 'Product', criticality: 'High', owner: 'Product' },
      { id: 'customer', name: 'Anchor customer launch', type: 'Customer', criticality: 'Critical', owner: 'Sales' }
    ],
    edges: [
      { from: 'tsmc-n7', to: 'soc' }, { from: 'arm-ip', to: 'soc' }, { from: 'eda', to: 'soc' },
      { from: 'osat-a', to: 'soc' }, { from: 'substrate', to: 'osat-a' },
      { from: 'soc', to: 'module' }, { from: 'module', to: 'customer' }
    ]
  };
  var priv;
  try { priv = JSON.parse(localStorage.getItem('fabgraph-private')) || null; } catch (e) { priv = null; }
  if (!priv || !priv.nodes) priv = JSON.parse(JSON.stringify(DEMO));
  var lastBlast = null;

  function savePriv() { try { localStorage.setItem('fabgraph-private', JSON.stringify(priv)); } catch (e) {} }
  function nodeName(id) { var n = priv.nodes.find(function (x) { return x.id === id; }); return n ? n.name : id; }

  function renderPrivate() {
    var opts = priv.nodes.map(function (n) {
      return '<option value="' + n.id + '">' + esc(n.name) + '</option>';
    }).join('');
    $('edge-from').innerHTML = opts; $('edge-to').innerHTML = opts; $('blast-select').innerHTML = opts;
    var warnings = L.singleSourceWarnings(priv.nodes, priv.edges);
    $('private-list').innerHTML =
      priv.nodes.map(function (n) {
        var deps = priv.edges.filter(function (e) { return e.to === n.id; })
          .map(function (e) { return esc(nodeName(e.from)); });
        return '<div class="node-row"><div><strong>' + esc(n.name) + '</strong> ' +
          '<span class="crit ' + esc(n.criticality) + '">' + esc(n.criticality) + '</span><br>' +
          '<span class="type">' + esc(n.type) + (n.owner ? ' · ' + esc(n.owner) : '') +
          (deps.length ? ' · depends on: ' + deps.join(', ') : ' · no suppliers tracked') + '</span></div>' +
          '<button type="button" class="del" data-del="' + n.id + '" title="Remove node">✕</button></div>';
      }).join('') +
      (warnings.length
        ? '<div class="warn"><strong>' + warnings.length + ' single-source warning(s):</strong><br>' +
          warnings.map(function (w) { return esc(w.nodeName) + ' ← only ' + esc(w.soleSupplierName); }).join('<br>') + '</div>'
        : '<div class="ok-note">No single-source dependencies in the current graph.</div>');
    Array.prototype.forEach.call(document.querySelectorAll('[data-del]'), function (el) {
      el.addEventListener('click', function () {
        priv.nodes = priv.nodes.filter(function (n) { return n.id !== el.dataset.del; });
        priv.edges = priv.edges.filter(function (e) { return e.from !== el.dataset.del && e.to !== el.dataset.del; });
        savePriv(); renderPrivate();
      });
    });
  }

  $('node-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var f = new FormData(ev.target);
    var name = String(f.get('name')).trim(); if (!name) return;
    var id = L.slugify(name), base = id, k = 2;
    while (priv.nodes.some(function (n) { return n.id === id; })) id = base + '-' + (k++);
    priv.nodes.push({ id: id, name: name, type: f.get('type'), criticality: f.get('criticality'), owner: String(f.get('owner') || '') });
    ev.target.reset(); savePriv(); renderPrivate();
  });
  $('edge-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var from = $('edge-from').value, to = $('edge-to').value;
    if (from === to) { $('csv-status').textContent = 'A node cannot depend on itself.'; return; }
    if (!priv.edges.some(function (e) { return e.from === from && e.to === to; }))
      priv.edges.push({ from: from, to: to, type: 'private' });
    savePriv(); renderPrivate();
  });
  $('csv-import').addEventListener('click', function () {
    var before = priv.nodes.length;
    var r = L.importCSV($('csv-input').value, priv.nodes, priv.edges);
    priv.nodes = r.nodes; priv.edges = r.edges;
    $('csv-status').textContent = 'Imported. Nodes ' + before + ' → ' + priv.nodes.length +
      ', edges now ' + priv.edges.length + (r.errors.length ? '. Issues: ' + r.errors.join('; ') : '.');
    savePriv(); renderPrivate();
  });
  $('demo-reset').addEventListener('click', function () {
    priv = JSON.parse(JSON.stringify(DEMO)); savePriv(); renderPrivate();
    $('blast-result').innerHTML = ''; $('report-print').hidden = true;
  });

  $('blast-run').addEventListener('click', function () {
    var id = $('blast-select').value;
    var r = L.blastRadius(priv.nodes, priv.edges, id);
    lastBlast = r;
    if (!r.ok) { $('blast-result').innerHTML = '<div class="warn">' + esc(r.error) + '</div>'; return; }
    var cls = r.riskScore >= 60 ? 'high' : r.riskScore >= 30 ? 'med' : 'low';
    var layers = Object.keys(r.byDistance).sort().map(function (d) {
      return '<li><strong>Step ' + d + ':</strong> ' + r.byDistance[d].map(function (x) { return esc(nodeName(x)); }).join(', ') + '</li>';
    }).join('');
    $('blast-result').innerHTML =
      '<p>If <strong>' + esc(nodeName(id)) + '</strong> slips:</p>' +
      '<div class="risk ' + cls + '">' + r.riskScore + '<span style="font-size:1rem;color:var(--muted)">/100 risk</span></div>' +
      '<p><strong>' + r.affected.length + '</strong> downstream node(s) affected, ' +
      '<strong>' + r.products.length + '</strong> product(s): ' +
      (r.products.map(function (x) { return esc(nodeName(x)); }).join(', ') || 'none') +
      '. Max chain depth ' + r.maxDepth + '.</p>' +
      (layers ? '<ul>' + layers + '</ul>' : '<p>Nothing downstream depends on it in this graph.</p>') +
      (r.warnings.length
        ? '<div class="warn"><strong>Single-source exposure in the blast zone:</strong><br>' +
          r.warnings.map(function (w) { return esc(w.nodeName) + ' has exactly one supplier (' + esc(w.soleSupplierName) + ')'; }).join('<br>') + '</div>'
        : '') +
      '<p class="fineprint">Risk score is a triage heuristic (affected nodes + products + critical nodes + single-source warnings), not a probability.</p>';
    $('report-print').hidden = false;
  });

  $('report-print').addEventListener('click', function () {
    if (!lastBlast || !lastBlast.ok) return;
    var r = lastBlast, today = new Date().toISOString().slice(0, 10);
    var rows = r.affected.map(function (id) {
      var n = priv.nodes.find(function (x) { return x.id === id; });
      return '<tr><td>' + esc(n.name) + '</td><td>' + esc(n.type) + '</td><td>' + esc(n.criticality) + '</td><td>' + esc(n.owner || '—') + '</td></tr>';
    }).join('');
    var warnings = L.singleSourceWarnings(priv.nodes, priv.edges);
    $('print-report').innerHTML =
      '<h1>FabGraph — Private Dependency Blast-Radius Report</h1>' +
      '<p>Generated ' + today + '. Scenario: <strong>' + esc(nodeName(r.startId)) + '</strong> slips/fails. ' +
      'Risk score ' + r.riskScore + '/100 (triage heuristic). ' + r.affected.length + ' downstream nodes, ' +
      r.products.length + ' products affected.</p>' +
      '<h2>Affected nodes</h2><table><tr><th>Node</th><th>Type</th><th>Criticality</th><th>Owner</th></tr>' + rows + '</table>' +
      '<h2>Single-source warnings (whole graph)</h2>' +
      (warnings.length ? '<ul>' + warnings.map(function (w) {
        return '<li>' + esc(w.nodeName) + ' — sole supplier: ' + esc(w.soleSupplierName) + '</li>'; }).join('') + '</ul>'
        : '<p>None.</p>') +
      '<h2>Recommended next step</h2><p>Book the FabGraph 3-week pilot (₹1,49,999 India / $4,999 global): ' +
      'full private graph with your team, ranked single-source exposure, costed mitigation shortlist. ' +
      'Contact: anujjha.101296@gmail.com</p>' +
      '<p><em>Demo/self-serve data entered in-browser; verify dependencies before acting. FabGraph seed data is honestly labelled researched vs inferred.</em></p>';
    window.print();
  });

  renderGrid(); renderPrivate();
})();
