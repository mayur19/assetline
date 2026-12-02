# Tasks
Everything that is not built yet, grouped into milestones. Sizes are relative: S is a contained change, M is a feature, L is a subsystem, XL is a large piece of hard engineering. Task IDs are referenced from the code, so a stub's error message points here.
160 tasks: 20 S, 84 M, 46 L, 10 XL.

## M1 · Data generation and loading

The generator and loaders already produce and read every table. These tasks make them faster, richer and harder to plan against.

### AL-101 · Typed streaming loaders with parse errors that name the file and line

Size: M · Depends on: none

Replace the ad-hoc readers in `src/data/load.ts` with typed streaming parsers for every table. A malformed line must fail with the file, line number and field, never a silent NaN. Done when a corrupted copy of each table is rejected with a precise message and loading scale 1 stays under 60 s.

### AL-102 · Binary columnar cache for orders and readings

Size: L · Depends on: AL-101

Write a compact column-per-file cache (typed arrays, little-endian, with a header and checksum) next to the CSV tables, built once and memory-mapped-style read afterwards. Demand expansion and reliability must be able to stream 50M readings and 10M orders from it. Done when reading all readings from the cache is at least 10x faster than CSV and the cache is rebuilt automatically when the manifest fingerprint changes.

### AL-103 · Site time zones with daylight-saving rules

Size: M · Depends on: none

Give each region a time zone with daylight-saving transitions (made-up rules, two per year, different dates per region) and make the generator and `shiftWindows` honour them. Shifts that span a transition get longer or shorter by an hour. Done when calendar tests cover the spring and autumn transitions, including a night shift that crosses one.

### AL-104 · Parallel generation across worker threads, byte-identical to one thread

Size: L · Depends on: none

Split the asset range across worker threads, each writing its own chunk files, and merge the manifest. Output must be identical, file for file, to the single-threaded run. Done when generation at scale 1 uses 4 workers, the pinned summary still passes, and G01 is met on the target machine.

### AL-105 · Technician contracts: overtime caps, rest periods, consecutive days

Size: M · Depends on: none

Generate per-technician contract rules: weekly overtime cap, minimum 11 hours between shifts, at most 6 consecutive working days. Add them to the model and to the data files. Done when the rules are generated deterministically and documented in SPEC §3.

### AL-106 · Road network factors and barriers

Size: L · Depends on: none

Straight-line travel is too kind. Generate a per-region road factor (1.2–1.8) and a few barriers (rivers, mountain ranges as line segments) that force a detour through crossing points. Travel time becomes the shortest path through crossings times the road factor. Done when `travelMinutes` uses the network, a precomputed site-to-site table is cached per region, and validator tests cover a barrier detour.

### AL-107 · Asset hierarchies and shared outages

Size: M · Depends on: none

Group assets under parent functional locations (a line, a substation). Some tasks need the parent shut down, which takes every child out at once. Done when the generator writes parent links for 30% of assets and the model exposes them.

### AL-108 · Condition-based strategies

Size: M · Depends on: none

Add a third strategy kind triggered by a condition indicator (vibration, temperature) with its own generated readings and thresholds. Done when the generator writes condition readings for 5% of assets and SPEC §4.3 describes the trigger rule.

### AL-109 · Part supersession and kits

Size: M · Depends on: none

Generate supersession chains (part A replaced by B from a date) and kits (a part that is really five parts). Done when the parts table carries both and the ledger spec says how reservations treat them.

### AL-110 · Seasonal demand and regional holiday calendars

Size: S · Depends on: none

Make some strategies seasonal (only in summer, or never in winter) and give regions holiday calendars that cluster around year end. Done when demand expansion can read the season rules and the generator pin is updated on purpose.

### AL-111 · Data set verification command

Size: S · Depends on: none

`npm run gen -- --verify <dir>` streams every table, recomputes counts and fingerprints and compares them to the manifest. Done when a single changed byte is reported with its table.

### AL-112 · Pinned summaries at more scales

Size: S · Depends on: none

Pin seed 1 summaries at scales 0.001 and 0.01 as well as 0.0005, run only when an environment flag is set so normal tests stay fast. Done when all three pins pass.

### AL-113 · Data set diff tool

Size: M · Depends on: AL-101

Compare two generated data sets table by table and print the first differing records with context. Done when it can explain a one-record change in a 0.1-scale set in under a minute.

### AL-114 · Import from external CSV exports

Size: M · Depends on: AL-101

Accept assets, technicians and stock from plain CSV files in a documented layout, validated row by row, so the planner can run on data that did not come from the generator. Done when a bad row is reported with its line number and the rest of the import is refused.

## M2 · Demand expansion

Turns strategies, meters and open work into the task list for the year (SPEC §5.2).

### AL-201 · Time-based strategy expansion anchored on last completed PM

Size: M · Depends on: AL-101

Implement `expandTimeStrategies`: find each strategy's last completed PM in the history, step forward by the interval, build windows with the tolerance, and clip to the horizon. Done when hand-built fixtures for each rule in §5.2 pass, including assets with no PM on record.

### AL-202 · Overdue work and catch-up windows

Size: M · Depends on: AL-201

Occurrences already overdue at minute 0 get a catch-up window, and the next occurrence is spaced from the catch-up's due date, not stacked on top of it. Done when an asset overdue by three intervals yields one catch-up task, not three.

### AL-203 · Strategy suppression: a bigger service covers a smaller one

Size: L · Depends on: AL-201

When an annual service and a quarterly inspection on the same asset fall within tolerance of each other, the annual one covers the quarterly. Define the cover relation per class and drop covered tasks with a record of why. Done when demand at scale 0.01 drops covered tasks and every drop is listed in a report.

### AL-204 · Meter forecast and meter-based task expansion

Size: L · Depends on: AL-102

Implement `forecastMeterTasks` per SPEC §5.2: usage rate from the last 180 days since the last reset, next threshold, crossing date, windows from the rate. Done when fixtures with steady, accelerating and reset meters give the expected due dates.

### AL-205 · Meter reset detection and robust rates

Size: M · Depends on: AL-204

Detect resets that are not flagged (value drops sharply), ignore outlier readings, and fall back to the class rate with too few readings. Done when a fixture with an unflagged reset and two outliers forecasts within 1 day of the clean answer.

### AL-206 · Forecast back-testing harness

Size: L · Depends on: AL-204

Hold out the last 90 days of readings, forecast threshold crossings from the rest, and score the error. Done when the harness prints mean absolute error in days per class at scale 0.1 and the forecast beats the naive class-rate method on at least 50 of 60 classes.

### AL-207 · Condition-based tasks

Size: M · Depends on: AL-108

Turn condition readings that cross a threshold into tasks with short windows. Done when generated condition data produces tasks whose count matches the planted crossings.

### AL-208 · Open corrective backlog

Size: S · Depends on: none

Implement `openCorrectiveTasks`: every order with `downEnd > 0` becomes a task due at 0 with the remaining repair time and a short window by criticality. Done when the count matches the generator's open repairs exactly.

### AL-209 · Visits: packaging same-site tasks

Size: L · Depends on: AL-201

Group tasks on the same site with overlapping windows into visits that one technician can do back to back, so the planner places a visit as a unit when that saves travel. Done when packaging cuts the number of placement units by at least 20% at scale 0.1 without changing what can be placed.

### AL-210 · Demand expansion at full scale within D01

Size: L · Depends on: AL-201, AL-204, AL-208, AL-102

Stream assets, orders and readings in parallel and produce the task list for scale 1 within 45 s on 4 cores. Done when D01 is met on the target machine.

### AL-211 · Deterministic task IDs and stable diffs

Size: M · Depends on: AL-201

Task IDs follow SPEC §5.2 so a rerun on the same data gives the same IDs and a small data change gives a small task diff. Done when changing one asset's strategy changes only that asset's tasks.

### AL-212 · Demand versus capacity report

Size: M · Depends on: AL-210

Per region, skill and month: required skill-hours against available technician hours. Done when the report prints for scale 1 and flags every region and skill above 90% load.

### AL-213 · Feasibility pre-check

Size: M · Depends on: AL-201

Before planning, find tasks no technician could ever do (no one with the skill and level in the region, window inside a blackout, window shorter than the duration). Done when these are listed with reasons and match what the planner later reports.

### AL-214 · Tasks that need the parent asset down

Size: L · Depends on: AL-107

Tasks marked as needing a parent outage must be scheduled together inside one outage window for the parent, and every child is unavailable during it. Done when demand groups them and the validator can check the grouping.

## M3 · Planning engine

The core of the product. A plan must have zero validator violations, place as much criticality-weighted work as possible, and scale to the full fleet (SPEC §5, §6).

### AL-301 · Planning engine: construction heuristic

Size: XL · Depends on: AL-201, AL-204, AL-208

Implement `plan()`: order tasks by urgency and difficulty (narrow windows, rare skills, crews, criticality), and insert each into the best technician day that can take it, checking every hard rule as it goes. Done when the output passes the validator with zero violations at scale 0.01 and places at least 95% of weighted demand there.

### AL-302 · Capacity model for technician days

Size: L · Depends on: AL-301

Keep each technician's day as an ordered route with free gaps, so the planner can ask "where could this 90-minute job fit on Tuesday?" in microseconds. Done when a micro-benchmark answers 1M such queries per second per core.

### AL-303 · Cheapest insertion with travel

Size: L · Depends on: AL-302

Insert a job into a day route at the position that adds the least travel, checking the depot legs. Done when insertion results match a brute-force search on 10,000 random small days.

### AL-304 · Crew tasks

Size: L · Depends on: AL-303

Place crew tasks so every member is free at the same time, each with their own travel. Done when crew tasks at scale 0.01 are placed and the validator finds no crew or overlap violations.

### AL-305 · Skill matching with substitutes

Size: M · Depends on: AL-301

Allow a higher level to stand in for a lower one and define skill substitutes per class (for example, instrumentation can do controls work at one level lower). Done when substitutes are used only when the primary pool is full and the validator accepts the result.

### AL-306 · Blackouts and one job per asset at a time

Size: M · Depends on: AL-301

Make the search respect asset blackouts and keep two jobs off the same asset at once. Done when neither V-BLACKOUT nor V-ASSET appears in any planner output in the regression suite.

### AL-307 · Parts-aware placement

Size: L · Depends on: AL-301

Reserve parts as tasks are placed: prefer the crew's depot, fall back to other depots in the region with the one-day lead time, and leave the task unscheduled with NO_PARTS when nothing is available. Done when planner output passes every parts check against the stock snapshot.

### AL-308 · Objective: criticality weights and lateness

Size: M · Depends on: AL-301

Implement the objective in SPEC §5.5 and use it to choose between candidate placements. Done when the objective is printed per plan and two plans can be compared exactly.

### AL-309 · Local search inside and across days

Size: XL · Depends on: AL-313

Relocate, swap, and reorder jobs within and across technician days to cut lateness and travel and to make room for unscheduled work, accepting only moves that keep the plan valid. Done when local search improves the construction plan's objective by at least 10% at scale 0.01 within 60 s.

### AL-310 · Ruin and recreate over regions and weeks

Size: XL · Depends on: AL-309

Remove a region-week of assignments and rebuild it with a different ordering, keeping the result when it improves. Done when it raises placed weighted demand at scale 0.1 above what local search alone reaches.

### AL-311 · Unscheduled reasons with evidence

Size: L · Depends on: AL-301

Record why each task was left out and enough evidence for the validator to confirm it (which technicians were considered, which windows were tried). Done when every non-capacity reason in a scale 0.01 plan is confirmed by AL-602.

### AL-312 · Deterministic plans

Size: M · Depends on: AL-402

Same input, seed and worker count must give a byte-identical plan, regardless of thread timing. Done when ten runs of scale 0.01 with 4 workers produce identical files.

### AL-313 · Fast objective deltas

Size: L · Depends on: AL-308

Compute the objective change of a move without re-evaluating the plan. Done when a delta for any move is checked against a full recomputation on 100,000 random moves.

### AL-314 · Streaming plan files

Size: M · Depends on: none

Read and write plans with millions of assignments without holding the JSON text in memory. Done when a scale 1 plan round-trips with peak memory under 2 GiB.

### AL-315 · Lower bound for plan quality

Size: L · Depends on: AL-212

Compute an upper bound on placeable weighted demand per region and skill from capacity and windows, so P03 can be put in context. Done when the bound is reported next to every plan and is never below the planner's result.

### AL-316 · Overtime as soft capacity

Size: M · Depends on: AL-105

Let shifts stretch within the contract's overtime cap at a cost in the objective. Done when overtime appears only when it saves weighted unplaced work and stays within every cap.

### AL-317 · Ordering a technician's day by geography

Size: L · Depends on: AL-303

Re-sequence each day's jobs to shorten travel while keeping every window. Done when re-sequencing cuts total travel at scale 0.01 by at least 15% compared to insertion order.

### AL-318 · Deadline and best-so-far

Size: M · Depends on: AL-301

Track the best valid plan and return it when the deadline arrives, from any phase. Done when a run with a 10 s deadline at scale 0.1 returns a valid plan on time.

### AL-319 · Home-region affinity and travel fairness

Size: M · Depends on: AL-309

Prefer technicians from the asset's nearest depot and spread long drives fairly. Done when no technician's weekly travel exceeds three times the regional median in a scale 0.1 plan.

### AL-320 · Why this technician: placement explanations

Size: M · Depends on: AL-311

For any assignment, report the candidates considered and why this one won. Done when the API can answer for any task in a scale 0.01 plan.

## M4 · Planner at full scale

Getting from a correct planner to one that handles 2M assets and 20k technicians inside the budgets.

### AL-401 · Decomposition by region and skill pool

Size: L · Depends on: AL-301

Split the problem into regions and skill pools that interact only at borders, so they can be planned in parallel. Done when decomposed planning at scale 0.1 is within 1% of the undecomposed objective.

### AL-402 · Worker-thread pool with shared state

Size: XL · Depends on: AL-401

Run decomposed subproblems on 4 worker threads, sharing read-only data through SharedArrayBuffer and merging results deterministically. Done when scale 0.1 planning is at least 3x faster on 4 workers than on 1.

### AL-403 · Borrowing technicians across region borders

Size: L · Depends on: AL-401

Let technicians near a border take work from the neighbouring region when their own is light. Done when cross-region assignments raise placed weighted demand in the scale 0.1 regression set.

### AL-404 · Compact memory layout

Size: L · Depends on: AL-301

Store tasks, technicians and routes in typed arrays rather than objects so scale 1 fits in 12 GiB (P02). Done when peak memory for the full plan is measured and within P02.

### AL-405 · Indexes for free capacity

Size: L · Depends on: AL-302

Index free time per technician per day by skill so the planner can find candidates without scanning all 20,000 technicians. Done when candidate lookups at scale 1 take under 50 microseconds on average.

### AL-406 · Spatial index of sites

Size: M · Depends on: none

Grid or tree index of sites for neighbour moves and nearby-technician lookups. Done when nearest-depot and k-nearest-site queries match brute force on 10,000 random points.

### AL-407 · Full-scale plan within P01

Size: XL · Depends on: AL-402, AL-404, AL-405, AL-210

Plan the whole of scale 1 inside 600 s on the target machine with zero violations and P03 quality. Done when P01, P02, P03 and P04 are all reported MET by the bench.

### AL-408 · Profiling notes and hot-path fixes

Size: M · Depends on: AL-407

Profile a full run, write down where the time goes, and fix the top five hot spots. Done when the notes are in `docs/perf.md` and each fix shows its before and after.

### AL-409 · Checkpoints and resume

Size: M · Depends on: AL-312

Write a checkpoint every few minutes so a long run can resume after a crash with the same final result. Done when killing and resuming a scale 0.1 run gives a byte-identical plan.

### AL-410 · Quality regression suite

Size: M · Depends on: AL-301

Fixed data sets at scales 0.01 and 0.1 with recorded objective values; a change that worsens quality by more than 0.5% fails. Done when the suite runs in under ten minutes.

### AL-411 · Load balancing across workers

Size: M · Depends on: AL-402

Estimate subproblem cost and assign work so no worker idles while another has a long queue. Done when worker utilisation at scale 1 stays above 85%.

### AL-412 · Peak memory in the bench

Size: S · Depends on: none

Sample resident memory during planning and report the peak for P02. Done when the bench prints it.

### AL-413 · Seed sweep

Size: S · Depends on: AL-301

Run the planner with ten seeds and report the spread of the objective. Done when the report shows mean and worst case at scale 0.01.

### AL-414 · Greedy baseline

Size: M · Depends on: AL-301

A deliberately simple earliest-due-first planner to compare against. Done when every quality report shows the baseline next to the real planner.

## M5 · Incremental replanning

A plan lives for a year. Absences, breakdowns and late parts arrive every day, and the plan must absorb them quickly without churning everyone's calendar.

### AL-501 · Incremental replanning after a disruption

Size: XL · Depends on: AL-309

Implement `replan()`: find the assignments a change invalidates, remove them, repair locally, and leave the rest alone. Done when every change type in this milestone produces a valid plan.

### AL-502 · Technician absence

Size: L · Depends on: AL-501

A technician becomes absent for a span: their work moves to others or is rescheduled. Done when a week's absence is absorbed at scale 1 within P05 and the plan stays valid.

### AL-503 · Breakdowns

Size: L · Depends on: AL-501

New corrective tasks arrive with short windows and high criticality and may push preventive work out. Done when 1,000 breakdowns in one region are absorbed within P06 with a valid plan.

### AL-504 · Late parts

Size: M · Depends on: AL-501, AL-307

A part delivery slips: affected tasks move past the new arrival date or switch depot. Done when a delay affecting 500 tasks is absorbed with a valid plan.

### AL-505 · Minimal disruption

Size: L · Depends on: AL-501

Limit how many existing assignments a replan may move and prefer moves within the same day. Done when replans report how many assignments moved and the suite shows fewer moves than a full replan by at least 10x.

### AL-506 · Frozen window

Size: M · Depends on: AL-501

Assignments in the next 48 hours are locked unless a rule forces them to move. Done when a replan never touches the frozen window except to remove now-impossible work.

### AL-507 · P05 benchmark

Size: M · Depends on: AL-502

Scripted absence scenario at scale 1 with timing. Done when the bench reports P05.

### AL-508 · P06 benchmark

Size: M · Depends on: AL-503

Scripted 1,000-breakdown scenario at scale 1 with timing. Done when the bench reports P06.

### AL-509 · Plan diffs

Size: M · Depends on: AL-501

A compact diff format between plan versions and a tool to apply and invert it. Done when applying a diff and its inverse returns the original plan exactly.

### AL-510 · Versioned plans while people read them

Size: L · Depends on: AL-509

Readers see a consistent plan version while a replan is being written. Done when concurrent API readers never see a half-applied replan.

### AL-511 · A day of disruptions, replayed

Size: L · Depends on: AL-501

Replay a generated stream of a day's disruptions, replanning after each and validating after each. Done when 500 events replay at scale 0.1 with zero violations at every step.

### AL-512 · New asset blackout mid-year

Size: M · Depends on: AL-501

A production blackout added after planning moves the affected work. Done when the replan is valid and only that asset's work moves.

## M6 · Validator

The validator is the referee. It has to be fast enough for full-scale plans and trustworthy enough that a pass means something.

### AL-601 · Streaming validator within V01

Size: L · Depends on: AL-314

Validate a scale 1 plan without loading it whole, within 60 s. Done when V01 is met.

### AL-602 · Certificates for unscheduled reasons

Size: XL · Depends on: AL-311

Check the evidence behind NO_SKILLED_TECH, NO_PARTS, ASSET_BLACKOUT and WINDOW_TOO_NARROW, so a planner cannot dump work with a false reason. Done when a planted false reason in each category is caught.

### AL-603 · Overtime and rest checks

Size: M · Depends on: AL-105

Check overtime caps, minimum rest between shifts and maximum consecutive days. Done when each rule has a violation code and a test.

### AL-604 · Daylight-saving aware windows

Size: M · Depends on: AL-103

Shift windows across clock changes in the validator and calendar. Done when tests across both transitions pass.

### AL-605 · Parent-outage checks

Size: M · Depends on: AL-214

Tasks needing a parent outage are inside one outage, and children are untouched during it. Done when both violations are caught by tests.

### AL-606 · Parts against a ledger snapshot

Size: M · Depends on: AL-713

Check reservations against a ledger snapshot taken at planning time rather than the generator's stock file. Done when the validator reads a snapshot from the ledger API.

### AL-607 · Validator fuzzing

Size: L · Depends on: none

Mutate valid plans at random (shift a job, swap a technician, drop a reservation) and check the validator flags exactly the expected codes. Done when 100,000 mutations run clean.

### AL-608 · Independent brute-force validator

Size: L · Depends on: AL-607

A second validator that checks a minute-by-minute grid, slow but obviously right, for cross-checking at small scale. Done when both agree on every fuzzed plan at scale 0.001.

### AL-609 · Violation report page

Size: S · Depends on: none

Render a validator result as a static HTML report grouped by code. Done when the report opens in a browser with links to each technician's day.

### AL-610 · JSON output and exit codes

Size: S · Depends on: none

Validator CLI emits JSON and uses distinct exit codes for invalid plans and bad input. Done when both are documented and tested.

### AL-611 · Visit checks

Size: M · Depends on: AL-209

When tasks are packaged into visits, check that a visit's jobs run back to back on one technician. Done when broken visits are caught.

### AL-612 · Road network travel checks

Size: M · Depends on: AL-106

Use the road network travel times in the validator. Done when a plan that ignores a barrier is caught.

## M7 · Spare-parts ledger

A PostgreSQL ledger that never lets stock go negative and never reserves the same units twice, under heavy concurrency (SPEC §8).

### AL-701 · Schema migrations

Size: M · Depends on: none

Versioned migrations with an up path and a check that the live schema matches. Done when an old schema upgrades in place and the check passes.

### AL-702 · PostgreSQL ledger operations with idempotency keys and ordered row locks

Size: XL · Depends on: AL-701

Implement `PgLedger.apply` for every operation in SPEC §8.2: one transaction each, key lookup in `op_results`, row locks in a fixed order, checks, movements, row updates, stored result. Done when all 16 concurrency scenarios without faults pass.

### AL-703 · Multi-line reservations without deadlocks

Size: L · Depends on: AL-702

Reserve many lines atomically, locking rows in a global order, and retry on serialisation failure. Done when S04 and S12 pass with zero deadlock errors surfacing to clients.

### AL-704 · Transfers with an in-transit state

Size: L · Depends on: AL-702

Transfers leave the source immediately and arrive later; in-transit stock is neither available nor lost. Done when conservation holds across in-transit stock and a new scenario covers it.

### AL-705 · Reservation expiry sweeper

Size: M · Depends on: AL-702

A background job expires reservations past their hold time, racing safely with issue and release. Done when S03 passes with the sweeper running.

### AL-706 · Cycle counts with shortages

Size: M · Depends on: AL-702

When a count comes in below what is reserved, refuse it as SHORTAGE and raise an exception record for a person to resolve. Done when S06 passes and shortages are listed.

### AL-707 · Retry policy

Size: M · Depends on: AL-702

Retry serialisation failures and deadlocks inside the ledger with backoff and a cap. Done when no scenario shows a retryable error as a refusal.

### AL-708 · Conservation audit

Size: M · Depends on: AL-702

A SQL audit that checks on-hand against the movement sum and reserved against active reservations for every row. Done when it runs after every scenario and on demand.

### AL-709 · Plan reservations into the ledger

Size: L · Depends on: AL-702, AL-307

Turn a plan's reservations into ledger reservations in bulk, idempotently, and release those of tasks that move. Done when reserving a scale 0.1 plan's parts is idempotent and conservation holds.

### AL-710 · Reorder points

Size: M · Depends on: AL-702

Suggest replenishment when available stock at a depot falls below a reorder point derived from demand. Done when suggestions match a hand-worked fixture.

### AL-711 · Supersession in reservations

Size: M · Depends on: AL-109, AL-702

A reservation for a superseded part can be filled by its replacement. Done when the reference ledger and the database agree on a supersession fixture.

### AL-712 · 1,000 sessions

Size: M · Depends on: AL-702

Connection handling for 1,000 concurrent sessions: pool sizing, server settings, and a clear error when the server cannot take them. Done when S13 runs with 1,000 real connections.

### AL-713 · Snapshot reads

Size: M · Depends on: AL-702

Read stock and reservations at a single consistent point without blocking writers. Done when mid-run snapshots never show a half-applied operation.

### AL-714 · Archiving old movements

Size: L · Depends on: AL-708

Move old movements to an archive table while keeping conservation checkable through a stored opening balance. Done when the audit still passes after archiving half the log.

### AL-715 · Ledger metrics

Size: S · Depends on: AL-702

Lock waits, retries and operation latency per kind, exposed for the bench. Done when L02 can be read from these metrics.

### AL-716 · Kits

Size: M · Depends on: AL-109, AL-703

Reserving a kit reserves all its components or none. Done when a kit scenario passes against the reference.

### AL-717 · Ledger at a million rows

Size: M · Depends on: AL-712

Run the ledger with the full ~1M stock rows loaded and confirm the scenarios still pass and latency holds. Done when S13 runs on the full stock table.

## M8 · Concurrency harness

The harness already drives 1,000 clients against any ledger and checks the history. These tasks add real faults and a stronger checker.

### AL-801 · Clients in worker threads with their own connections

Size: L · Depends on: none

Move clients out of one event loop into worker threads so client-side scheduling does not hide server contention. Done when 1,000 clients across 4 workers produce a history the checker accepts.

### AL-802 · Consistent mid-run snapshots

Size: M · Depends on: AL-713

Take snapshots inside a REPEATABLE READ transaction and record their position in the log. Done when the never-negative check runs on snapshots that are provably consistent.

### AL-803 · Linearisability check for refusals

Size: XL · Depends on: none

Prove that every INSUFFICIENT refusal was justified: there is an order of operations consistent with real time where the stock really was short. Done when a ledger that refuses at random is caught, and all scenarios pass against a correct ledger.

### AL-804 · Saved histories and offline checking

Size: M · Depends on: none

Write histories to disk and check them later, so a failing run can be studied. Done when a saved history from every scenario reloads and checks the same.

### AL-805 · Shrinking failing histories

Size: L · Depends on: AL-804

When a check fails, cut the history down to the smallest set of operations that still fails. Done when a planted double reservation shrinks to under 20 operations.

### AL-806 · Fault: killed connections

Size: M · Depends on: AL-702

Terminate random backends mid-transaction during S09 and S15. Done when those scenarios run with the fault and pass against a correct ledger.

### AL-807 · Fault: server restart under load

Size: L · Depends on: AL-702

Restart PostgreSQL during S10 and let clients reconnect. Done when S10 runs with restarts and passes.

### AL-808 · Fault: slow commits

Size: M · Depends on: AL-702

Slow down commits (for example with synchronous commit delays) to stretch lock hold times in S11. Done when S11 runs with the fault and passes.

### AL-809 · Fault: lock timeouts

Size: M · Depends on: AL-707

Set short lock and statement timeouts in S12 so serialisation failures and timeouts are frequent. Done when S12 runs with the fault and passes.

### AL-810 · One clock across workers

Size: M · Depends on: AL-801

Record times from one monotonic source so real-time order is meaningful across worker threads. Done when the real-time check gives no false alarms with 4 workers.

### AL-811 · Quick mode

Size: S · Depends on: none

A reduced client and operation count for everyday runs. Done when quick mode finishes all scenarios in under two minutes.

### AL-812 · Throughput and latency harness

Size: M · Depends on: AL-702

Run S13 for a fixed time and report sustained operations per second and p99 latency for L01 and L02. Done when the bench reports both.

### AL-813 · Scenarios as data

Size: S · Depends on: none

Describe scenarios in JSON so new ones need no code. Done when the sixteen built-in scenarios load from files.

### AL-814 · Checker for 10M-operation histories

Size: L · Depends on: none

Make the checker linear in history size and memory-light so very long runs can be checked. Done when a 10M-operation history checks in under five minutes.

## M9 · Reliability

Reliability figures per SPEC §7, checked against hand-worked fixtures and generator ground truth.

### AL-901 · Merged, clipped downtime

Size: S · Depends on: none

Implement `downtimeMinutes`: clip each order to the window and merge overlapping and touching intervals. Done when every fixture's downtime matches.

### AL-902 · MTBF and failure rate

Size: S · Depends on: AL-901

Implement `mtbfHours` and `failureRatePer1000h` from merged uptime. Done when the fixtures match to 1e-9.

### AL-903 · Availability

Size: S · Depends on: AL-902

Implement inherent and operational availability. Done when the fixtures match to 1e-9.

### AL-904 · Renewal intervals

Size: M · Depends on: none

Implement `renewalIntervals` with left truncation and right censoring per SPEC §7.4. Done when fixtures R08–R10 match.

### AL-905 · Weibull fit with censoring

Size: M · Depends on: AL-904

Implement `fitWeibull` by solving the profile equation robustly (bracketing plus Newton) and handle edge cases (no complete intervals, a single interval, identical values). Done when W01–W05 and R08–R10 match to 1e-6 and recovery passes 60/60.

### AL-906 · B10 life

Size: S · Depends on: AL-905

Implement `b10Days`. Done when the fixtures match.

### AL-907 · Power-law process

Size: M · Depends on: none

Implement `fitPowerLaw` for repairable assets. Done when R11 and R12 match.

### AL-908 · Survival curves

Size: M · Depends on: AL-904

Kaplan–Meier survival per class from renewal intervals, with censoring. Done when a hand-worked fixture matches step by step.

### AL-909 · Confidence bounds for fitted parameters

Size: L · Depends on: AL-905

Fisher-matrix confidence bounds on β and η. Done when bounds on generated data cover the true parameters at roughly the stated rate across 60 classes and 20 seeds.

### AL-910 · Fleet figures within R01

Size: L · Depends on: AL-902, AL-903, AL-905, AL-102

Compute every figure for all 2M assets and fit every class from 10M orders within 30 s. Done when R01 is met.

### AL-911 · Roll-ups

Size: M · Depends on: AL-902

Figures by site, region and class, with the right way to combine them (sum uptime and failures, never average the MTBFs). Done when roll-ups match a hand-worked two-site fixture.

### AL-912 · Messy history

Size: M · Depends on: AL-901

Handle orders with end before start, zero-length repairs and duplicates by flagging and excluding them with a count. Done when a fixture of bad records gives the documented result.

### AL-913 · Interval recommendations

Size: L · Depends on: AL-905

From a class's Weibull fit and cost figures, recommend a PM interval that minimises cost per day. Done when recommendations match a hand-worked case and appear in the reliability report.

### AL-914 · Recovery at full scale

Size: M · Depends on: AL-905, AL-910

At scale 1, all 60 classes recover β and η within 2%. Done when the recovery runner reports 60/60 at scale 1.

### AL-915 · Trend test before fitting

Size: M · Depends on: AL-907

A Laplace trend test per asset to tell renewal behaviour from a worsening asset, and use it to choose between the Weibull and power-law reports. Done when a fixture with a clear trend is classified correctly.

## M10 · API

The read and write API the UI and other tools use (SPEC §10).

### AL-1001 · Routing, validation and errors

Size: M · Depends on: none

Replace the hand-rolled switch with a small router that validates query parameters and returns consistent errors. Done when every endpoint rejects bad input with a 400 and a message.

### AL-1002 · Loaded data with indexes

Size: M · Depends on: AL-101

Load assets, technicians and the plan once with lookups by ID, site and technician. Done when single-entity lookups answer in under a millisecond at scale 1.

### AL-1003 · Indexed plan slice API

Size: L · Depends on: AL-1002

Answer "technicians a..b, days x..y" from an index, not a scan. Done when U02 is met at scale 1.

### AL-1004 · Search

Size: M · Depends on: AL-1002

Search assets and technicians by ID, site, class and skill. Done when searches at scale 1 answer within 100 ms.

### AL-1005 · Live ledger reads

Size: M · Depends on: AL-713

Stock and reservations from the ledger rather than the generated snapshot. Done when the stock view shows live values during a scenario run.

### AL-1006 · Write operations

Size: L · Depends on: AL-501, AL-702

Report a breakdown, record an absence, reserve and release parts, with validation and idempotency keys. Done when each write is covered by an API test and triggers the right replan or ledger operation.

### AL-1007 · Replan jobs

Size: M · Depends on: AL-509

Start a replan, poll its status, and fetch its diff. Done when a replan started from the API completes and its diff is retrievable.

### AL-1008 · Reliability endpoints

Size: M · Depends on: AL-911

Figures per asset and roll-ups per class, site and region. Done when the endpoints match the reliability runner's numbers.

### AL-1009 · Change notifications

Size: M · Depends on: AL-1007

Server-sent events when the plan or stock changes. Done when an open UI updates after a replan without reloading.

### AL-1010 · API load test

Size: M · Depends on: AL-1003

Simulate 200 users browsing plan slices and stock. Done when p95 stays within U02 under that load.

## M11 · Browser UI

The UI today is a plain week Gantt and a stock table.

### AL-1101 · UI shell and routing

Size: S · Depends on: none

Proper views with URLs for plan, stock, reliability and technician pages. Done when each view has a shareable URL.

### AL-1102 · Technician list and filters

Size: M · Depends on: AL-1004

Filter technicians by depot, skill and pattern. Done when filters work on 20,000 technicians without lag.

### AL-1103 · Drag to reassign with live validation

Size: XL · Depends on: AL-1006, AL-1105

Drag a job to another technician or time; show violations live and refuse to commit an invalid move. Done when a dragged move that breaks travel time is shown and refused, and a valid one is saved through the API.

### AL-1104 · Zoom: day, week, month

Size: L · Depends on: AL-1105

Zoom levels with appropriate detail and smooth transitions. Done when month view shows load bands instead of individual jobs.

### AL-1105 · Virtualised Gantt for 20,000 rows

Size: L · Depends on: AL-1003

Draw only visible rows and fetch slices as the user scrolls. Done when U01 is met.

### AL-1106 · Map of a technician's day

Size: L · Depends on: none

Draw the day's route between sites on a simple map canvas. Done when the route matches the plan's order and travel times.

### AL-1107 · Stock and movement history

Size: M · Depends on: AL-1005

Per depot stock with its movement history. Done when the movement list for a row adds up to its on-hand.

### AL-1108 · Parts panel per task

Size: M · Depends on: AL-1005

Show a task's reservations and their state. Done when a task opened from the Gantt shows its parts.

### AL-1109 · Reliability dashboard

Size: L · Depends on: AL-1008

Charts for MTBF, MTTR, availability and Weibull fits by class. Done when the charts match the API numbers for a chosen class.

### AL-1110 · Frame-time probe

Size: M · Depends on: AL-1105

Playwright script that scrolls the Gantt through 20,000 rows and records frame times. Done when the bench reports U01 from it.

### AL-1111 · Unscheduled work queue

Size: M · Depends on: AL-311

List unscheduled tasks with reasons and evidence, sortable by criticality. Done when every unscheduled task in a scale 0.01 plan is listed.

### AL-1112 · Keyboard and screen reader pass

Size: M · Depends on: none

Keyboard navigation through the Gantt and tables, labelled controls. Done when every action can be done without a mouse.

## M12 · Running it end to end

Tying the pieces together on the target machine.

### AL-1201 · One command from data to report

Size: M · Depends on: AL-301, AL-210

`npm run pipeline -- --scale s` generates data, expands demand, plans, validates, runs reliability and the bench. Done when it runs end to end at scale 0.01.

### AL-1202 · Full-scale run report

Size: M · Depends on: AL-1201

A report with every budget, the plan's quality, validator result and reliability recovery for a scale 1 run. Done when the report is produced from one pipeline run.

### AL-1203 · Target machine checks

Size: S · Depends on: none

A script that checks Node, PostgreSQL settings, cores and memory before a full run. Done when it flags each missing requirement clearly.

### AL-1204 · Structured logs and timings

Size: S · Depends on: none

Phase timings and counts in a structured log for every run. Done when the full-scale report is built from the log.

### AL-1205 · Operator guide

Size: S · Depends on: none

How to run each piece, read the results and recover from a failed run. Done when someone new can do a scale 0.01 run from the guide alone.

### AL-1206 · Release packaging

Size: S · Depends on: none

Package the built app with a lockfile resolved against the mirror. Done when a clean machine installs and runs the tests offline.
