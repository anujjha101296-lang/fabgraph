/* FabGraph AI copilot (demo) + disruption radar data — pure functions.
   HONEST LABEL: extraction here is rule-based entity matching against the
   seed dataset, NOT an LLM. Production swaps extract() for an LLM API call
   with the same output shape {nodes, edges, matched, unmatched}. */
(function (root) {
  'use strict';

  var TYPE_KEYWORDS = [
    [/foundry|wafer|fab\b|tape.?out/i, 'Foundry'],
    [/osat|packag|assembly|substrate/i, 'OSAT'],
    [/\bip\b|licen[cs]e|core|cortex|risc/i, 'IP'],
    [/eda|synthesis|place.and.route|verification tool/i, 'EDA Tool'],
    [/soc|chip|module|board|product|device/i, 'Product'],
    [/customer|launch|oem/i, 'Customer']
  ];
  function guessType(text) {
    for (var i = 0; i < TYPE_KEYWORDS.length; i++)
      if (TYPE_KEYWORDS[i][0].test(text)) return TYPE_KEYWORDS[i][1];
    return 'Vendor';
  }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

  /* Extract nodes/edges from pasted vendor/BOM text.
     - Known companies matched by full name or distinctive first token.
     - Lines "A -> B", "A supplies B", "B depends on A" become edges.
     - Other capitalised phrases become candidate vendor nodes. */
  function extract(text, companies) {
    text = String(text || '');
    var lower = text.toLowerCase(), nodes = {}, edges = [], matched = [];
    // Canonical alias map so "Cadence" and "Cadence Design Systems" are one node.
    var alias = {};
    (companies || []).forEach(function (c) {
      alias[slug(c.name)] = c;
      var first = c.name.split(/[\s(]/)[0];
      if (first.length >= 4) alias[slug(first)] = c;
    });
    function addNode(name, type, criticality) {
      var canon = alias[slug(name)];
      if (canon && !type) { name = canon.name; }
      var id = slug(name);
      if (!nodes[id]) nodes[id] = { id: id, name: name, type: type || guessType(name),
        criticality: criticality || 'Normal', owner: '' };
      else if (criticality === 'High') nodes[id].criticality = 'High';
      return nodes[id];
    }
    function lineCriticality(line) {
      return /critical|single.?source|sole.?source|only supplier/i.test(line) ? 'High' : 'Normal';
    }
    (companies || []).forEach(function (c) {
      var first = c.name.split(/[\s(]/)[0];
      if (lower.indexOf(c.name.toLowerCase()) !== -1 ||
          (first.length >= 5 && new RegExp('\\b' + first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(text))) {
        addNode(c.name, c.stageName === 'Foundry' ? 'Foundry' :
          c.stageName === 'Packaging & OSAT' ? 'OSAT' :
          c.stageName === 'IP Cores' ? 'IP' :
          c.stageName === 'EDA Tools' ? 'EDA Tool' : 'Vendor');
        matched.push(c.name);
      }
    });
    text.split(/\n|;/).forEach(function (line) {
      var m = line.match(/^\s*(.+?)\s*(?:->|→|supplies|feeds)\s*(.+?)\s*$/i) ||
              line.match(/^\s*(.+?)\s+depends on\s+(.+?)\s*$/i);
      if (m) {
        var depends = /depends on/i.test(line);
        var crit = lineCriticality(line);
        var a = addNode(m[depends ? 2 : 1].replace(/^[-*•\s]+/, '').trim(), null, crit);
        var b = addNode(m[depends ? 1 : 2].trim(), null, 'Normal');
        if (a.id !== b.id && !edges.some(function (e) { return e.from === a.id && e.to === b.id; }))
          edges.push({ from: a.id, to: b.id, type: 'private' });
        return;
      }
      var item = line.replace(/^[-*•\d.)\s]+/, '').trim();
      if (item.length >= 3 && item.length <= 60 && /[A-Z]/.test(item) && !/^(vendor|supplier|item|component|name)$/i.test(item))
        addNode(item.split(/[:,-]/)[0].trim(), null, lineCriticality(line));
    });
    var nodeList = Object.values(nodes);
    return { nodes: nodeList, edges: edges, matched: matched,
             unmatched: nodeList.filter(function (n) { return matched.indexOf(n.name) === -1; })
                                .map(function (n) { return n.name; }),
             confidence: nodeList.length ? Math.round(100 * matched.length / nodeList.length) : 0,
             method: 'rule-based demo extraction (production: LLM API)' };
  }

  /* Plain-English Q&A over a private graph, answered from graph logic.
     logic = FabGraphLogic (blastRadius, singleSourceWarnings). */
  function answer(question, nodes, edges, logic) {
    var q = String(question || '').toLowerCase();
    function findNode() {
      var best = null;
      nodes.forEach(function (n) {
        var key = n.name.toLowerCase();
        if (q.indexOf(key) !== -1 || key.split(/\s+/).some(function (w) {
          return w.length >= 5 && q.indexOf(w) !== -1;
        })) if (!best || n.name.length > best.name.length) best = n;
      });
      return best;
    }
    if (/single.?source|sole|only one supplier/.test(q)) {
      var w = logic.singleSourceWarnings(nodes, edges);
      return w.length
        ? 'Single-source exposures: ' + w.map(function (x) {
            return x.nodeName + ' depends only on ' + x.soleSupplierName; }).join('; ') + '.'
        : 'No single-source dependencies in this graph.';
    }
    var node = findNode();
    if (!node) return 'I could not match a node in your graph. Try naming one exactly, e.g. "What breaks if ' +
      (nodes[0] ? nodes[0].name : 'X') + ' slips?"';
    if (/who depends|depended on by|customers|downstream/.test(q) && !/break|slip|fail/.test(q)) {
      var r0 = logic.blastRadius(nodes, edges, node.id);
      return r0.affected.length
        ? node.name + ' is depended on (transitively) by: ' +
          r0.affected.map(function (id) { return nameOf(nodes, id); }).join(', ') + '.'
        : 'Nothing downstream depends on ' + node.name + ' in this graph.';
    }
    if (/supplier|depends on|upstream/.test(q) && !/break|slip|fail/.test(q)) {
      var ups = edges.filter(function (e) { return e.to === node.id; })
                     .map(function (e) { return nameOf(nodes, e.from); });
      return ups.length ? node.name + ' depends on: ' + ups.join(', ') + '.'
                        : node.name + ' has no suppliers tracked.';
    }
    var r = logic.blastRadius(nodes, edges, node.id);
    return 'If ' + node.name + ' slips: risk ' + r.riskScore + '/100, ' + r.affected.length +
      ' downstream node(s) affected' +
      (r.products.length ? ', product(s) hit: ' + r.products.map(function (id) { return nameOf(nodes, id); }).join(', ') : '') +
      (r.warnings.length ? '. Single-source exposure in the blast zone: ' +
        r.warnings.map(function (x) { return x.nodeName; }).join(', ') : '') +
      '. Run the QUBO optimiser below for the cheapest mitigation set.';
  }
  function nameOf(nodes, id) {
    var n = nodes.find(function (x) { return x.id === id; });
    return n ? n.name : id;
  }

  /* Simulated disruption feed — clearly labelled, never presented as news. */
  var RADAR_EVENTS = [
    { id: 'evt-foundry-queue', severity: 'High', simulated: true,
      title: 'SIMULATED: Leading-edge foundry queue slips 6 weeks',
      detail: 'Allocation tightens for N7-class slots; fabless customers without a second source face launch risk.',
      companyIds: ['tsmc'], quboBoost: ['qualify-backup-foundry', 'buffer-wafers'] },
    { id: 'evt-export-controls', severity: 'Critical', simulated: true,
      title: 'SIMULATED: New export controls on advanced EDA licences',
      detail: 'Licence renewals for sign-off tools face review; burst capacity and escrow hedges matter.',
      companyIds: ['cadence', 'synopsys'], quboBoost: ['eda-licence-hedge', 'ip-second-source'] },
    { id: 'evt-substrate', severity: 'Medium', simulated: true,
      title: 'SIMULATED: Substrate panel allocation cut 20%',
      detail: 'OSAT lines slow; buffer stock and dual-OSAT qualification reduce exposure.',
      companyIds: ['tataelec', 'kaynes'], quboBoost: ['buffer-substrate', 'dual-osat'] },
    { id: 'evt-osat-fire', severity: 'High', simulated: true,
      title: 'SIMULATED: OSAT plant outage, 4-week recovery',
      detail: 'Packaging capacity drops; expedite lanes and second OSAT qualification are the mitigations.',
      companyIds: ['cgsemi', 'spel'], quboBoost: ['dual-osat', 'expedite-lane'] }
  ];

  /* Propagate an event through the public graph: downstream dependents. */
  function propagate(event, companies, edges, logic) {
    var nodes = companies.map(function (c) {
      return { id: c.id, name: c.name, type: c.stage >= 6 ? 'Product' : 'Vendor', criticality: 'Normal' };
    });
    var affected = {}, products = 0;
    event.companyIds.forEach(function (id) {
      if (!nodes.some(function (n) { return n.id === id; })) return;
      var r = logic.blastRadius(nodes, edges, id);
      r.affected.forEach(function (x) { affected[x] = 1; });
      products += r.products.length;
    });
    var ids = Object.keys(affected).sort();
    var byId = {}; companies.forEach(function (c) { byId[c.id] = c; });
    var india = ids.filter(function (id) { return byId[id] && byId[id].country === 'India'; });
    var inSet = {}; ids.concat(event.companyIds).forEach(function (id) { inSet[id] = 1; });
    var propEdges = edges.filter(function (e) { return inSet[e.from] && affected[e.to]; });
    var inferred = propEdges.filter(function (e) { return e.type === 'inferred'; }).length;
    return { affectedIds: ids, affectedCount: ids.length,
             affectedNames: ids.slice(0, 12).map(function (id) { return nameOf(nodes, id); }),
             indiaAffectedCount: india.length,
             indiaAffectedNames: india.slice(0, 8).map(function (id) { return nameOf(nodes, id); }),
             propagationEdges: propEdges.length,
             inferredSharePct: propEdges.length ? Math.round(100 * inferred / propEdges.length) : 0 };
  }

  var api = { extract: extract, answer: answer, RADAR_EVENTS: RADAR_EVENTS, propagate: propagate };
  root.FabGraphCopilot = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
