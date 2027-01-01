/* FabGraph QUBO optimiser — pure functions, shared browser/Node.
   Mitigation selection is multivariate/combinatorial: choose a subset of
   binary actions x_i in {0,1} minimising
       E(x) = sum_i Q_ii x_i + sum_{i<j} Q_ij x_i x_j  +  mu * max(0, cost(x)-B)^2
   Q_ii = cost_i - lambda * riskReduction_i          (pay cost, buy risk down)
   Q_ij = lambda * overlap_ij - synergy_ij           (shared-dependency
          double-counting penalty, minus complementarity bonus)
   The same Q matrix is quantum-ready: it is exactly the Ising/QUBO input a
   quantum annealer or QAOA circuit consumes (exportQUBO). Today we solve it
   classically with simulated annealing — NO quantum advantage is claimed.
   Costs are in ₹ lakh so coefficients stay O(1-100). */
(function (root) {
  'use strict';

  var DEFAULT_ACTIONS = [
    { id: 'qualify-backup-foundry', name: 'Qualify backup foundry slot', kind: 'Dual-source',
      cost: 42, riskReduction: 38, covers: ['foundry', 'wafer'], detail: 'Second-source tape-out slot reservation + qualification run' },
    { id: 'dual-osat', name: 'Dual-source OSAT packaging', kind: 'Dual-source',
      cost: 18, riskReduction: 22, covers: ['osat', 'packaging'], detail: 'Qualify OSAT B for the anchor package' },
    { id: 'buffer-substrate', name: 'Buffer stock: substrates (12 wks)', kind: 'Buffer stock',
      cost: 12, riskReduction: 16, covers: ['substrate', 'osat'], detail: 'Pre-buy substrate panels against allocation' },
    { id: 'buffer-wafers', name: 'Buffer stock: wafers (8 wks)', kind: 'Buffer stock',
      cost: 26, riskReduction: 20, covers: ['foundry', 'wafer'], detail: 'Wafer bank at primary foundry' },
    { id: 'ip-second-source', name: 'IP second-source / escrow', kind: 'Redesign',
      cost: 15, riskReduction: 14, covers: ['ip', 'licence'], detail: 'Escrow + fallback IP evaluation' },
    { id: 'eda-licence-hedge', name: 'EDA licence hedge (burst pool)', kind: 'Hedge',
      cost: 9, riskReduction: 11, covers: ['eda', 'licence'], detail: 'Burst licence pool for sign-off peaks' },
    { id: 'expedite-lane', name: 'Expedite lane retainer', kind: 'Expedite',
      cost: 7, riskReduction: 9, covers: ['logistics', 'packaging'], detail: 'Priority freight + customs lane' },
    { id: 'redesign-pincompat', name: 'Pin-compatible redesign', kind: 'Redesign',
      cost: 55, riskReduction: 34, covers: ['ip', 'foundry', 'osat'], detail: 'Remove single-vendor lock-in at board level' }
  ];

  function overlap(a, b) {
    var shared = a.covers.filter(function (t) { return b.covers.indexOf(t) !== -1; }).length;
    return shared * 6; // risk points double-counted per shared dependency tag
  }
  function synergy(a, b) {
    // Complementary kinds reinforce: e.g. buffer + dual-source covers the
    // qualification gap. Small bonus, only when no shared tag.
    if (overlap(a, b) > 0) return 0;
    var pair = [a.kind, b.kind].sort().join('+');
    return (pair === 'Buffer stock+Dual-source' || pair === 'Expedite+Hedge') ? 3 : 0;
  }

  function buildQUBO(actions, opts) {
    opts = opts || {};
    var lambda = opts.lambda == null ? 1 : opts.lambda;
    var n = actions.length, Q = [];
    for (var i = 0; i < n; i++) {
      Q.push(new Array(n).fill(0));
      Q[i][i] = +(actions[i].cost - lambda * actions[i].riskReduction).toFixed(4);
    }
    for (var a = 0; a < n; a++) for (var b = a + 1; b < n; b++) {
      Q[a][b] = +(lambda * overlap(actions[a], actions[b]) - synergy(actions[a], actions[b])).toFixed(4);
    }
    return { Q: Q, lambda: lambda, budget: opts.budget == null ? 80 : opts.budget,
             mu: opts.mu == null ? 0.05 : opts.mu, actions: actions };
  }

  function quboEnergy(Q, x) {
    var e = 0;
    for (var i = 0; i < x.length; i++) if (x[i]) {
      e += Q[i][i];
      for (var j = i + 1; j < x.length; j++) if (x[j]) e += Q[i][j];
    }
    return e;
  }
  function totals(actions, x) {
    var cost = 0, risk = 0;
    actions.forEach(function (a, i) { if (x[i]) { cost += a.cost; risk += a.riskReduction; } });
    // Effective risk reduction discounts double-counted overlap.
    var eff = risk;
    for (var i = 0; i < actions.length; i++) for (var j = i + 1; j < actions.length; j++)
      if (x[i] && x[j]) eff -= overlap(actions[i], actions[j]);
    return { cost: cost, riskReduction: risk, effectiveRiskReduction: Math.max(0, eff) };
  }
  function energy(model, x) {
    var t = totals(model.actions, x);
    var excess = Math.max(0, t.cost - model.budget);
    return quboEnergy(model.Q, x) + model.mu * excess * excess;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Simulated annealing (classical). Seeded => reproducible demos/tests.
     Incremental delta evaluation: field h_i = Q_ii + sum_{j != i} W_ij x_j
     (W = symmetrised Q) makes each flip O(n) instead of recomputing the
     full O(n^2) energy. Steps scale with n, restart 0 is greedy-seeded,
     a mid-run reheat bump escapes shallow minima, and every restart ends
     with steepest-descent polish to a true local optimum. Benchmarked
     2027-01-01 vs Blood/Python (hidden_files spike report): the win is
     algorithmic, language choice was <3x, so JS stays. */
  function anneal(model, opts) {
    opts = opts || {};
    var n = model.actions.length, rng = mulberry32(opts.seed == null ? 42 : opts.seed);
    var steps = opts.steps || Math.min(80000, Math.max(6000, 400 * n));
    var restarts = opts.restarts || 6;
    var W = [];
    for (var a = 0; a < n; a++) { W.push(new Array(n).fill(0)); }
    for (var p = 0; p < n; p++) for (var q = p + 1; q < n; q++) W[p][q] = W[q][p] = model.Q[p][q];
    var best = null, history = [];
    for (var r = 0; r < restarts; r++) {
      var x = new Array(n).fill(0);
      if (r === 0) { // greedy seed: best diagonal benefit per lakh first
        var order = model.actions.map(function (_, i) { return i; }).sort(function (i, j) {
          return (model.Q[i][i] / model.actions[i].cost) - (model.Q[j][j] / model.actions[j].cost);
        });
        var spent = 0;
        order.forEach(function (i) {
          if (model.Q[i][i] < 0 && spent + model.actions[i].cost <= model.budget) {
            x[i] = 1; spent += model.actions[i].cost;
          }
        });
      } else {
        for (var i0 = 0; i0 < n; i0++) x[i0] = rng() < 0.4 ? 1 : 0;
      }
      var h = new Array(n), cost = 0;
      for (var i1 = 0; i1 < n; i1++) {
        h[i1] = model.Q[i1][i1];
        if (x[i1]) cost += model.actions[i1].cost;
        for (var j1 = 0; j1 < n; j1++) if (x[j1]) h[i1] += W[i1][j1];
      }
      var cur = energy(model, x);
      var delta = function (i) {
        var s = x[i] ? -1 : 1;
        var e0 = Math.max(0, cost - model.budget);
        var e1 = Math.max(0, cost + s * model.actions[i].cost - model.budget);
        return s * h[i] + model.mu * (e1 * e1 - e0 * e0);
      };
      var flip = function (i, d) {
        var s = x[i] ? -1 : 1;
        x[i] ^= 1; cost += s * model.actions[i].cost; cur += d;
        for (var j = 0; j < n; j++) h[j] += s * W[j][i];
      };
      for (var s2 = 0; s2 < steps; s2++) {
        var frac = s2 / steps;
        var T = 6 * Math.pow(0.01 / 6, frac) * ((frac > 0.55 && frac < 0.65) ? 3 : 1);
        var i2 = Math.floor(rng() * n), d2 = delta(i2);
        if (d2 <= 0 || rng() < Math.exp(-d2 / T)) flip(i2, d2);
        if (r === 0 && s2 % Math.max(1, Math.floor(steps / 40)) === 0) history.push(+cur.toFixed(2));
      }
      for (;;) { // steepest-descent polish
        var bi = -1, bd = -1e-12;
        for (var i3 = 0; i3 < n; i3++) { var d3 = delta(i3); if (d3 < bd) { bd = d3; bi = i3; } }
        if (bi < 0) break;
        flip(bi, bd);
      }
      cur = energy(model, x); // resync against float drift in delta accumulation
      if (!best || cur < best.energy) best = { x: x.slice(), energy: cur };
    }
    history.push(+best.energy.toFixed(2));
    var t = totals(model.actions, best.x);
    return { x: best.x, energy: +best.energy.toFixed(4), cost: t.cost,
             riskReduction: t.riskReduction, effectiveRiskReduction: t.effectiveRiskReduction,
             chosen: model.actions.filter(function (_, i) { return best.x[i]; }),
             history: history, solver: 'simulated-annealing (classical)' };
  }

  /* Exact branch-and-bound. Bound: current partial energy + sum over
     undecided i of min(0, field_i) where field_i counts Q_ii, interactions
     with decided-selected vars, and only negative interactions with other
     undecided vars; budget penalty is monotone in cost so the current
     penalty is a floor. Valid for any sign pattern. Use to verify the
     annealer well past brute-force size (n=8 today, headroom to ~34). */
  function exact(model) {
    var n = model.actions.length;
    if (n > 40) throw new Error('exact limited to 40 variables');
    var order = model.actions.map(function (_, i) { return i; }).sort(function (i, j) {
      return Math.abs(model.Q[j][j]) - Math.abs(model.Q[i][i]);
    });
    var x = new Array(n).fill(0), best = { x: x.slice(), energy: energy(model, x) };
    var nodes = 0;
    function dfs(k, partial, cost) {
      nodes++;
      var excess = Math.max(0, cost - model.budget);
      var bound = partial + model.mu * excess * excess;
      for (var a = k; a < n; a++) {
        var i = order[a], field = model.Q[i][i];
        for (var b = 0; b < k; b++) if (x[order[b]]) field += model.Q[Math.min(i, order[b])][Math.max(i, order[b])];
        for (var c = k; c < n; c++) if (c !== a) {
          var qij = model.Q[Math.min(i, order[c])][Math.max(i, order[c])];
          if (qij < 0) field += qij;
        }
        if (field < 0) bound += field;
      }
      if (bound >= best.energy - 1e-12) return;
      if (k === n) {
        var e = energy(model, x);
        if (e < best.energy) best = { x: x.slice(), energy: e };
        return;
      }
      var idx = order[k];
      var add = model.Q[idx][idx];
      for (var b2 = 0; b2 < k; b2++) if (x[order[b2]])
        add += model.Q[Math.min(idx, order[b2])][Math.max(idx, order[b2])];
      x[idx] = 1; dfs(k + 1, partial + add, cost + model.actions[idx].cost);
      x[idx] = 0; dfs(k + 1, partial, cost);
    }
    dfs(0, 0, 0);
    var t = totals(model.actions, best.x);
    return { x: best.x, energy: +best.energy.toFixed(4), cost: t.cost,
             effectiveRiskReduction: t.effectiveRiskReduction, nodesVisited: nodes,
             chosen: model.actions.filter(function (_, i) { return best.x[i]; }) };
  }

  function bruteForce(model) {
    var n = model.actions.length;
    if (n > 22) throw new Error('bruteForce limited to 22 variables');
    var best = null;
    for (var mask = 0; mask < (1 << n); mask++) {
      var x = Array.from({ length: n }, function (_, i) { return (mask >> i) & 1; });
      var e = energy(model, x);
      if (!best || e < best.energy) best = { x: x, energy: e };
    }
    var t = totals(model.actions, best.x);
    return { x: best.x, energy: +best.energy.toFixed(4), cost: t.cost,
             effectiveRiskReduction: t.effectiveRiskReduction,
             chosen: model.actions.filter(function (_, i) { return best.x[i]; }) };
  }

  function pareto(actions, opts) {
    opts = opts || {};
    return (opts.lambdas || [0.3, 0.6, 1, 1.5, 2.2, 3.2]).map(function (lambda) {
      var model = buildQUBO(actions, { lambda: lambda, budget: opts.budget, mu: opts.mu });
      var sol = anneal(model, { seed: 7 });
      return { lambda: lambda, cost: sol.cost, effectiveRiskReduction: sol.effectiveRiskReduction,
               energy: sol.energy, chosenIds: sol.chosen.map(function (a) { return a.id; }) };
    });
  }

  function exportQUBO(model, solution) {
    return {
      format: 'fabgraph-qubo/1',
      note: 'Quantum-ready QUBO. Energy = sum_i Q[i][i]x_i + sum_{i<j} Q[i][j]x_i x_j + mu*max(0,cost-budget)^2. ' +
            'Same matrix feeds a quantum annealer (Ising conversion) or QAOA cost Hamiltonian. ' +
            'Solved classically today; no quantum advantage claimed.',
      variables: model.actions.map(function (a, i) {
        return { index: i, id: a.id, name: a.name, kind: a.kind, cost_lakh_inr: a.cost,
                 risk_reduction_points: a.riskReduction, covers: a.covers };
      }),
      Q: model.Q, lambda: model.lambda, budget_lakh_inr: model.budget, mu: model.mu,
      classical_solution: solution ? { x: solution.x, energy: solution.energy, cost_lakh_inr: solution.cost,
        effective_risk_reduction: solution.effectiveRiskReduction, solver: solution.solver } : null
    };
  }

  var api = { DEFAULT_ACTIONS: DEFAULT_ACTIONS, buildQUBO: buildQUBO, quboEnergy: quboEnergy,
              energy: energy, totals: totals, anneal: anneal, bruteForce: bruteForce,
              pareto: pareto, exportQUBO: exportQUBO, overlap: overlap, exact: exact };
  root.FabGraphQUBO = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
