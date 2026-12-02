# Assetline

Assetline plans a year of maintenance for a very large fleet: two million
assets, twenty thousand technicians, fifty million meter readings and ten
million past work orders. It decides who does what, when, and with which
spare parts, and it keeps a parts ledger that never promises the same stock
to two jobs.

It is early. The data generator, the plan validator, the ledger's reference
model and its concurrency harness, and the reliability fixtures are in place.
The planner itself, the PostgreSQL ledger and most of the reliability maths
are not written yet. `docs/TASKS.md` lists everything that is left.

## What has to be true

The project is built around three claims, each with a checker in the repo:

- **Plans never break the rules.** `src/plan/validator.ts` rejects a plan if a
  technician is double-booked, works outside a shift or during an absence,
  lacks the skill, cannot drive from one job to the next in time, or if parts
  are missing or oversold. Twenty violation codes, all in `docs/SPEC.md` §5.3.
- **Stock never goes negative and is never reserved twice**, with 1,000
  clients hammering the ledger at once. The harness records every client
  operation, replays the database's movement log through a reference ledger
  and checks six properties (§9.4).
- **Reliability figures are right.** MTBF, MTTR, availability, Weibull and
  power-law fits match values worked out by hand in `fixtures/reliability`,
  and Weibull fits on generated histories recover the parameters the generator
  used.

The full one-year plan has a fixed time budget: 600 seconds on a 4-core,
16 GB machine (`bench/budgets.json`, P01).

## Stack

| Part | Choice |
|---|---|
| Language | TypeScript, compiled with `tsc`, running on Node 22 |
| Planner parallelism | `worker_threads` (planned; see M4 in the tasks) |
| Parts ledger | PostgreSQL through `pg` |
| Tests | `node:test`, no test framework |
| UI | Plain TypeScript in the browser, canvas Gantt, no framework |
| Data | Generated only: NDJSON and CSV chunk files with a fingerprinted manifest |

Runtime dependency: `pg`. Dev dependencies: `typescript`, `@types/node`,
`@types/pg`. Nothing else.

## Getting started

```sh
npm install
npm test                               # build and run the unit tests
npm run gen:dev                        # small data set in data/dev
npm run gen:full                       # the full 2M-asset data set (~3 GB)
npm run reliability                    # hand-worked figures and ground-truth recovery
npm run concurrency -- --self-check    # ledger scenarios against the reference
npm run concurrency                    # same scenarios against PostgreSQL
npm run bench -- --scale 1             # budgets
npm run serve -- --data data/dev       # UI on http://127.0.0.1:8740
```

The ledger tests need a throwaway PostgreSQL database and a raised connection
limit; see `docs/postgres.md`. Without `ASSETLINE_PG_URL` they are skipped.

## Where things stand

| Area | Done | Pending |
|---|---|---|
| Data generator | Seeded, per-entity generator for every table; scale 1 gives 2,000,000 assets, 20,000 technicians, 49,978,074 readings and 10,018,202 work orders (seed 1); per-seed calibration; failure histories from known Weibull parameters; pinned summary test | Parallel generation (G01 budget), daylight saving, road network, contracts, hierarchies, condition data, kits (M1) |
| Demand expansion | Task model | Time strategies, meter forecasts, corrective backlog, suppression, visits, full-scale run (M2) |
| Planner | Interfaces and stubs | Everything: construction, local search, crews, parts, parallel decomposition, full-scale run (M3, M4) |
| Replanning | Interface | Absences, breakdowns, late parts, minimal disruption (M5) |
| Validator | All 20 hard-rule checks, CLI, tests for every code | Streaming at full scale, certificates for unscheduled reasons, fuzzing (M6) |
| Ledger | Schema, reference ledger with all seven operations, PostgreSQL connection, seeding and snapshots | The PostgreSQL operations themselves, transfers in transit, expiry, kits (M7) |
| Concurrency harness | 16 scenarios of 1,000 clients, driver, six-property checker, broken-ledger test | Fault injection, linearisability check for refusals, shrinking (M8) |
| Reliability | Failure counting, MTTR, 17 hand-worked fixture files, recovery runner | Downtime merge, MTBF, availability, intervals, Weibull, B10, power law, fleet run (M9) |
| API and UI | Read-only API, week Gantt, stock table | Indexed slices, writes, virtualised Gantt, drag to reassign, dashboards (M10, M11) |

### Current numbers

| Check | Result |
|---|---|
| Unit tests | 42 pass, 1 skipped without a database (passes with one) |
| Ledger scenarios against PostgreSQL | 0/16 (the ledger operations are AL-702) |
| Ledger scenarios against the reference (harness self-check) | 16/16 |
| Hand-worked reliability figures | 24/104 |
| Weibull recovery, 60 classes at scale 0.2 | 0/60 |
| Budgets met | 0/14 |

Generating the full data set took 52 s single-threaded on a development
laptop against a 25 s budget (G01), so even the part that works is not yet
fast enough.

## Layout

```
src/gen/            data generator
src/data/           readers for generated data
src/plan/           task model, validator, planner and demand stubs
src/ledger/         schema, reference ledger, PostgreSQL ledger
src/concurrency/    scenarios, driver, history checker
src/reliability/    figures, fixtures runner, recovery runner
src/bench/          budget runner
src/server/         HTTP server for the UI
web/                browser UI
fixtures/           hand-worked reliability cases
docs/SPEC.md        the rules
docs/TASKS.md       what is left
```

## Licence

MIT. See `LICENSE`.
