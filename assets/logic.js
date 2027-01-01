/* FabGraph core logic — pure functions, shared by browser app and Node tests.
   Edge direction everywhere: {from: supplier, to: dependent/customer}. */
(function (root) {
  'use strict';

  function indexById(items) {
    var m = {};
    items.forEach(function (it) { m[it.id] = it; });
    return m;
  }

  /* Chokepoint score: how many tracked companies depend (directly) on this
     one, scaled 0-100 against the most-depended-upon company.
     Honest label: this measures documented dependence in THIS dataset,
     not real-world criticality. Inferred edges count half. */
  function chokepointScores(companies, edges) {
    var raw = {};
    companies.forEach(function (c) { raw[c.id] = 0; });
    edges.forEach(function (e) {
      if (raw[e.from] === undefined) return;
      raw[e.from] += (e.type === 'inferred' ? 0.5 : 1);
    });
    var max = 0;
    Object.keys(raw).forEach(function (k) { if (raw[k] > max) max = raw[k]; });
    var out = {};
    Object.keys(raw).forEach(function (k) {
      out[k] = { dependents: raw[k], score: max ? Math.round(100 * raw[k] / max) : 0 };
    });
    return out;
  }

  function neighbours(id, edges) {
    var suppliers = [], customers = [];
    edges.forEach(function (e) {
      if (e.to === id) suppliers.push(e);
      if (e.from === id) customers.push(e);
    });
    return { suppliers: suppliers, customers: customers };
  }

  /* Blast radius: if node X slips/fails, everything downstream that
     (transitively) depends on X. BFS over supplier->dependent edges.
     Returns affected ids grouped by distance, affected products,
     and single-source warnings among affected nodes. */
  function blastRadius(nodes, edges, startId) {
    var byId = indexById(nodes);
    if (!byId[startId]) return { ok: false, error: 'Unknown node: ' + startId };
    // One edge pass builds adjacency + supplier counts (warnings below
    // reuse them instead of rescanning). Index-pointer queue: shift()
    // made BFS O(N^2). Output order is unchanged. (2027-01-01 spike:
    // CSR/index-queue BFS ~50-100x the old shape at N=5000 in JS.)
    var downstream = {}, suppliersOf = {};
    edges.forEach(function (e) {
      (downstream[e.from] = downstream[e.from] || []).push(e.to);
      (suppliersOf[e.to] = suppliersOf[e.to] || []).push(e.from);
    });
    var dist = {}; dist[startId] = 0;
    var queue = [startId], head = 0, order = [];
    while (head < queue.length) {
      var cur = queue[head++];
      (downstream[cur] || []).forEach(function (nxt) {
        if (dist[nxt] === undefined && byId[nxt]) {
          dist[nxt] = dist[cur] + 1;
          queue.push(nxt); order.push(nxt);
        }
      });
    }
    var byDistance = {};
    order.forEach(function (id) {
      (byDistance[dist[id]] = byDistance[dist[id]] || []).push(id);
    });
    var products = order.filter(function (id) { return byId[id].type === 'Product'; });
    var warnings = [];
    nodes.forEach(function (nd) {
      var s = suppliersOf[nd.id] || [];
      if (s.length === 1 && byId[s[0]] && dist[nd.id] !== undefined && nd.id !== startId) {
        warnings.push({ nodeId: nd.id, nodeName: nd.name, soleSupplierId: s[0],
                        soleSupplierName: byId[s[0]].name, criticality: nd.criticality || 'Normal' });
      }
    });
    var critical = order.filter(function (id) { return byId[id].criticality === 'Critical'; });
    return {
      ok: true, startId: startId, affected: order, byDistance: byDistance,
      products: products, criticalAffected: critical, warnings: warnings,
      maxDepth: order.length ? Math.max.apply(null, order.map(function (i) { return dist[i]; })) : 0,
      riskScore: Math.min(100, order.length * 8 + products.length * 15 + critical.length * 10 + warnings.length * 5)
    };
  }

  /* A node is single-sourced when exactly one supplier feeds it.
     That supplier slipping stops the node — the classic hidden risk. */
  function singleSourceWarnings(nodes, edges) {
    var byId = indexById(nodes), suppliersOf = {};
    edges.forEach(function (e) {
      (suppliersOf[e.to] = suppliersOf[e.to] || []).push(e.from);
    });
    var out = [];
    nodes.forEach(function (n) {
      var s = suppliersOf[n.id] || [];
      if (s.length === 1 && byId[s[0]]) {
        out.push({ nodeId: n.id, nodeName: n.name, soleSupplierId: s[0],
                   soleSupplierName: byId[s[0]].name, criticality: n.criticality || 'Normal' });
      }
    });
    return out;
  }

  /* Minimal CSV parser (quoted fields, commas, CRLF). */
  function parseCSV(text) {
    var rows = [], row = [], field = '', inQuotes = false, i, ch;
    text = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    for (i = 0; i < text.length; i++) {
      ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
        } else field += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(field.trim()); field = ''; }
      else if (ch === '\n') { row.push(field.trim()); field = ''; if (row.some(Boolean)) rows.push(row); row = []; }
      else field += ch;
    }
    row.push(field.trim());
    if (row.some(Boolean)) rows.push(row);
    return rows;
  }

  function slugify(name) {
    return String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'node';
  }

  /* Import private-graph CSV. Two accepted shapes (header required):
       name,type,criticality,owner        -> nodes
       supplier,dependent                 -> edges (nodes auto-created)
     Returns {nodes, edges, errors} merged onto copies of existing. */
  function importCSV(text, existingNodes, existingEdges) {
    var rows = parseCSV(text), errors = [];
    var nodes = existingNodes.slice(), edges = existingEdges.slice();
    if (!rows.length) return { nodes: nodes, edges: edges, errors: ['Empty CSV'] };
    var header = rows[0].map(function (h) { return h.toLowerCase(); });
    var byName = {};
    nodes.forEach(function (n) { byName[n.name.toLowerCase()] = n; });
    function ensureNode(name, type, criticality, owner) {
      var key = name.toLowerCase();
      if (byName[key]) return byName[key];
      var id = slugify(name), base = id, k = 2;
      var ids = {}; nodes.forEach(function (n) { ids[n.id] = 1; });
      while (ids[id]) id = base + '-' + (k++);
      var node = { id: id, name: name, type: type || 'Vendor',
                   criticality: criticality || 'Normal', owner: owner || '' };
      nodes.push(node); byName[key] = node;
      return node;
    }
    var isEdges = header.indexOf('supplier') !== -1 && header.indexOf('dependent') !== -1;
    var isNodes = header.indexOf('name') !== -1;
    if (!isEdges && !isNodes) {
      return { nodes: nodes, edges: edges,
               errors: ['Header must contain name,type,... or supplier,dependent'] };
    }
    rows.slice(1).forEach(function (r, idx) {
      try {
        if (isEdges) {
          var a = ensureNode(r[header.indexOf('supplier')]);
          var b = ensureNode(r[header.indexOf('dependent')]);
          if (a.id === b.id) { errors.push('Row ' + (idx + 2) + ': self-edge skipped'); return; }
          if (!edges.some(function (e) { return e.from === a.id && e.to === b.id; }))
            edges.push({ from: a.id, to: b.id, type: 'private' });
        } else {
          var name = r[header.indexOf('name')];
          if (!name) { errors.push('Row ' + (idx + 2) + ': missing name'); return; }
          ensureNode(name,
            header.indexOf('type') !== -1 ? r[header.indexOf('type')] : 'Vendor',
            header.indexOf('criticality') !== -1 ? r[header.indexOf('criticality')] : 'Normal',
            header.indexOf('owner') !== -1 ? r[header.indexOf('owner')] : '');
        }
      } catch (err) { errors.push('Row ' + (idx + 2) + ': ' + err.message); }
    });
    return { nodes: nodes, edges: edges, errors: errors };
  }

  var api = { chokepointScores: chokepointScores, neighbours: neighbours,
              blastRadius: blastRadius, singleSourceWarnings: singleSourceWarnings,
              parseCSV: parseCSV, importCSV: importCSV, slugify: slugify };
  root.FabGraphLogic = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
