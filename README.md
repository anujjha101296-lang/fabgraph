# FabGraph vNext

Standalone, deployable FabGraph: free public semiconductor supply-chain map
(top of funnel) + **Private Dependency Graph** (the paid wedge) + 3-week pilot
landing. Built 2027-01-01 for Anuj Kumar Jha. No build step, no dependencies,
plain HTML/CSS/JS. Nothing here copies wafergraph.com code, data, or branding —
original implementation, original seed dataset.

## Why this shape (revenue logic)

A free public map already exists in the market, so the public map alone cannot
be the product. FabGraph uses it as lead generation and sells what a public
map structurally cannot do: model **one company's private dependencies**
(its IP licences, EDA seats, foundry slots, OSAT, vendors) and answer
"what breaks if this slips?" — ranked, with single-source warnings and a
printable report. Pilot: **3 weeks, ₹1,49,999 India / $4,999 global**, CTA by
email, plus a 25-minute customer-interview CTA for validation before selling.

Stretch target context (10 million in 1 month) is tracked honestly elsewhere;
this app is one revenue asset, not a guarantee. Realistic near-term money from
FabGraph = pilot sales after ~10 customer interviews confirm the pain.

## Run locally

```bash
cd ~/workspace/fabgraph
python3 -m http.server 8765
# open http://localhost:8765
```

## Test

```bash
node --check assets/app.js && node --check assets/logic.js && node --check assets/data.js
node --test test/logic.test.js
```

Logic (blast radius, single-source warnings, CSV import, chokepoint scores)
lives in `assets/logic.js` as pure functions shared by browser and Node tests.

## Files

| File | Purpose |
|---|---|
| `index.html` | Single page: hero, public map, graph explorer, private graph, pilot |
| `assets/styles.css` | Light-theme professional styling + print-report styles |
| `assets/data.js` | Seed dataset (generated, provenance note inside) |
| `assets/logic.js` | Pure logic: chokepoint, neighbours, blast radius, CSV |
| `assets/app.js` | UI wiring, SVG layered graph, localStorage private graph |
| `test/logic.test.js` | Node test suite (7 tests) |

## Dataset provenance & honesty

- **106 companies** (30 India) across 12 value-chain stages, **344 edges**
  (67 researched, 277 inferred) as of 1 Jan 2027; 36 edges carry a named
  source + note + checked date (§ in the UI), per-edge source backfill for
  older researched edges is in progress.
- Hand-curated from general public knowledge of the value chain.
  **Researched** = widely documented public supplier/customer relationship.
  **Inferred** = segment-typical relationship — a hypothesis to confirm,
  rendered dashed/`~` everywhere, counts half in chokepoint scores.
- Chokepoint score = documented dependents in *this* dataset. It reflects
  documentation depth, not proven real-world criticality; labelled as such
  in the UI. (Same honesty standard the competitor's methodology page uses.)
- No revenue/market-cap/financial figures are shown: none were verified for
  this seed, so none were invented. Add SEC EDGAR/Wikidata enrichment later
  with sources attached per field.
- Company focus lines are one-line summaries; verify before external claims,
  especially for the emerging Indian startups.
- Private-graph demo data is fictional ("EdgeVision SoC" etc.) and stays in
  the visitor's browser localStorage. Nothing is uploaded anywhere.

## Deploy free (Google Cloud is out — billing terminated)

Google Cloud billing for Anuj sir's account was terminated (per Gmail,
Dec 2026), so **do not plan on GCP** until billing is restored. Free options
that fit a static site, in order:

1. **GitHub Pages** (recommended first): create repo `fabgraph` under
   `anujjha101296-lang`, push this folder, Settings → Pages → deploy from
   branch root. Live at `https://anujjha101296-lang.github.io/fabgraph/`.
   Custom domain later via CNAME.
2. **Vercel free**: import the GitHub repo, framework preset "Other", no
   build command, output root. Good preview URLs per commit.
3. **Render free static site**: New → Static Site → connect repo, build
   command empty/`true`, publish directory `.`. Note free-tier spin-down
   applies to web services, not static sites.
4. **Cloudflare Pages free**: connect repo, no build command. Fast CDN,
   generous limits.

All four are ₹0. Deploy only with Anuj sir's explicit go-ahead (not done by
the builder agent). After deploy: add analytics (Plausible/GA), a real
contact form or calendar link, and OG meta tags.

## Merging with the existing FabGraph codebase

The prior FabGraph assets (Render app, deck, 711 tests per Claude review)
were **not in this workspace**, so vNext is standalone by design:

- `assets/logic.js` has zero DOM dependencies — port it as-is into the
  existing app (CommonJS export already included) and reuse its tests.
- `assets/data.js` is plain JSON-shaped data; import into the existing
  DB/API or keep as a seed fixture. Edge `type` field must survive the merge
  (honesty labelling is a feature, not decoration).
- UI sections are independent (`#map`, `#explorer`, `#private`, `#pilot`);
  lift the private-graph panel into the existing app first — it is the wedge.
- When the Render URL/repo is shared, verify the live app, then decide:
  vNext replaces the marketing front-end, existing app keeps any backend.

## Next revenue steps (in order)

1. Deploy free (above) + share link in outreach; measure interview bookings.
2. 10 customer interviews (validation pack already prepared) — kill/keep the
   private-graph wedge on evidence, not hope.
3. Sell 1–3 pilots at ₹1,49,999; deliver manually with this tool + spreadsheets
   before building accounts/auth/multi-tenancy.
4. Enrich dataset from open sources (SEC EDGAR, Wikidata, GLEIF) with
   per-field citations; convert inferred edges to researched where provable.
5. Only after paid pilots: hosted private graphs (auth, sharing, alerts when
   a tracked supplier slips), then subscription pricing.

## Upgrade 2027-01-01 (evening): copilot + radar + QUBO

- `assets/qubo.js` — mitigation selection as QUBO: binary actions, diagonal
  cost − λ·risk-reduction, off-diagonal overlap (double-counting) penalties
  and synergy bonuses, budget-cap penalty. Simulated-annealing solver
  (classical, seeded), brute-force verifier, λ-Pareto, quantum-ready JSON
  export (same matrix for annealer/QAOA). **No quantum advantage claimed.**
- `assets/copilot.js` — AI copilot demo: rule-based entity extraction from
  pasted vendor/BOM text (honestly labelled; production = LLM API, same
  output shape), plain-English Q&A over blast-radius logic, simulated
  disruption-radar events with graph propagation.
- `assets/upgrade.js` — UI wiring: copilot, radar feed (SIMULATED labels),
  QUBO matrix heatmap, convergence, Pareto bars, one-click radar→re-optimise.
- Tests: `node --test test/logic.test.js test/qubo.test.js` (17 tests).
- Positioning: AI risk copilot + quantum-ready optimisation, India wedge.
  First external target: Y Combinator Spring 2027 (deadline 22 Feb 2027,
  checked 1 Jan 2027) — pack in
  `~/workspace/goals/fabgraph-build-and-revenue/files/yc-application-pack.md`.

## YC-readiness sprint (1 Jan 2027)
Metrics/traction dashboard (honest zeros + targets), 90-second guided demo tour, data provenance badges,
pilot ROI calculator (honest no-payback case), YC one-pager section, skip-link/focus/reduced-motion a11y.
New: assets/yc.js, test/yc.test.js (6 tests; 23 total). Not deployed by builder — parent deploys.
