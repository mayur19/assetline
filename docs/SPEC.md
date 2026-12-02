# Assetline specification

This is the contract the code is written against. Section numbers are used in
comments throughout the source.

## 1. What Assetline does

Assetline plans a year of maintenance for a very large fleet: 2,000,000 assets
looked after by 20,000 technicians. It turns maintenance strategies and meter
readings into a list of tasks, places every task it can on a technician's
calendar without breaking any rule, keeps a spare-parts ledger that never hands
out the same stock twice, and reports reliability figures that can be checked
by hand.

There are three things that must hold, and each one has a checker in this
repository:

1. **No broken plans.** The validator (§5.3) rejects any plan where a
   technician is double-booked, works outside a shift, lacks the skill, or
   cannot physically get from one job to the next.
2. **No oversold stock.** Under 1,000 concurrent clients the ledger never lets
   stock go negative and never reserves the same units twice (§8, §9).
3. **Correct reliability figures.** MTBF, MTTR, availability and fitted failure
   models match hand-worked values, and fits on generated histories recover the
   parameters the generator used (§7).

All data is generated (§4). Nothing comes from a real fleet.

## 2. Data model

Types live in `src/model.ts`.

| Entity | Count at scale 1 | Notes |
|---|---|---|
| Region | 40 | own holiday calendar |
| Site | 2,000 | 10 per region are depots |
| Asset class | 60 | ground-truth failure parameters |
| Asset | 2,000,000 | 1–3 strategies, optional meter, blackouts |
| Technician | 20,000 | depot, skills with levels, shift pattern, absences |
| Part | 200,000 | |
| Stock row | ~1,000,000 | 2,500 parts per depot |
| Work order (history) | 10,000,000 ±1% | 2017–2026 |
| Meter reading | 50,000,000 ±1% | last two years |

### 2.1 Time

All times are integer minutes from the horizon start, 2027-01-01T00:00Z.
History before the horizon is negative. The plan horizon is 365 days:
`[0, 525600)`. Day `d` is `[d*1440, (d+1)*1440)` in UTC; local days are
shifted by the site's UTC offset.

## 3. Calendars and travel

### 3.1 Absences and holidays

A technician cannot work during any absence `[start, end)`. A region's
holidays remove that local day's shifts, except for patterns marked as working
holidays.

### 3.2 Shift patterns

Eight patterns (`src/calendar.ts`): weekday days, four tens, weekday earlies,
weekday lates, rotating nights, 2-2-3 days, 2-2-3 nights and a split weekday
with a lunch break. A pattern is a cycle of days; each day has zero or more
windows in local minutes. A window may end after 1440, meaning it runs past
midnight. A technician's `phase` is the offset into the cycle on day 0.

A job must fit entirely inside one window. It may not straddle a lunch break
or two consecutive shifts.

There is no daylight saving in v1 data. Adding it is AL-103 and AL-604.

### 3.3 Travel

Travel time between two sites is the straight-line distance in km at 60 km/h,
rounded up to the minute. Same site is 0. A technician starts each window at
their depot and must be back at the depot by the window's end.

## 4. Generated data

### 4.1 Determinism

Every entity is generated from its own random stream, seeded from
`(seed, kind, id)` (`src/util/rng.ts`). Any slice can be generated on its own
and matches a full run exactly.

### 4.2 Scale

`--scale s` multiplies every count except classes and skills, with small
minimums so tiny runs still make sense (`src/gen/scale.ts`). Budgets are
written against scale 1 only.

### 4.3 Strategies

Each asset has 1–3 strategies. Time strategies repeat every 30, 60, 90, 180 or
365 days (weights 5/10/25/30/30%). Meter strategies repeat every N meter units.
Duration is 60–180 minutes in 15-minute steps; 10% need a crew of two; 75% use
the class's main skill. Tolerance is 10% of the interval either side of the due
date. At scale 1 this comes to roughly 12–13 million tasks a year, about 70% of
technician capacity before travel, so the plan is tight but feasible.

### 4.4 Failure and maintenance history

Failures follow a renewal process per asset: from installation, uptime to the
next failure is Weibull(β, η) for the asset's class, repair time is lognormal,
and the clock restarts when the repair ends. Only failures starting inside
`[2017-01-01, 0)` are written. A repair still running at minute 0 is written
with `downEnd > 0`; it is open corrective work.

PM orders are written at random times in the observation window and do not
renew the failure clock. Their count per asset is calibrated per seed so scale
1 lands within 1% of 10,000,000 orders.

### 4.5 Meter readings

Metered assets get readings at random times over the last 730 days. Values
grow at the class's daily rate times lognormal noise. About 1% of readings
follow a reset (meter replaced), flagged in the data. Counts are calibrated so
scale 1 lands within 1% of 50,000,000 readings.

### 4.6 Files

```
manifest.json            counts, fingerprints, calibration, seed, scale
regions/part-00000.ndjson
sites/  classes/  parts/  techs/  assets/      NDJSON, chunked
stock/part-*.csv         part,location,onHand
workorders/part-*.csv    id,asset,kind,strategy,failure,downStart,downEnd,laborMin,tech,parts
readings/part-*.csv      meter,asset,at,value,reset
```

Each table's fingerprint is an order-independent hash of its lines.

### 4.7 Pinned summary

`tests/gen.test.ts` pins the count and fingerprint of every table for seed 1
at scale 0.0005. Changing the generator on purpose means updating the pin in
the same commit.

## 5. Planning problem

### 5.1 Tasks

A task (`src/plan/types.ts`) has an asset, a window `[earliest, latest]`, a due
date, a duration, a skill and minimum level, a crew size, a criticality (1 is
most critical) and a list of parts.

### 5.2 Demand expansion

- **Time strategies.** The anchor is the end of the last completed PM order for
  that strategy. Occurrence `k` is due at `anchor + k * interval`. With no PM on
  record, the first is due at `installedAt + interval`. An occurrence already
  overdue at minute 0 gets the window `[0, tolerance * interval]`. Later
  occurrences follow the planned due dates, not the actual ones.
- **Meter strategies.** The usage rate is the least-squares slope of value over
  time across readings since the last reset in the last 180 days (at least 3
  readings, otherwise the class rate). The next threshold is the next multiple
  of the interval above the last reading. Windows use the interval converted to
  days at that rate.
- **Corrective work.** Every order with `downEnd > 0` becomes a task due at 0
  with the remaining repair time, the class's main skill at level 2, and a
  latest finish of 2 days (criticality 1–2) or 7 days (3–5).

Task IDs are deterministic: `strategy.id * 64 + k` for preventive work, and
derived from the order ID for corrective work.

### 5.3 Hard rules (the validator)

`src/plan/validator.ts` reports every breach with a code:

| Code | Rule |
|---|---|
| V-UNKNOWN | assignment or entry for a task, technician or asset that does not exist |
| V-DUP | a task assigned twice, or both assigned and unscheduled |
| V-MISSING | a task neither assigned nor listed as unscheduled |
| V-REASON | unscheduled with a reason not in §5.4 |
| V-DURATION | `end - start` is not the task's duration |
| V-WINDOW | outside the task's window |
| V-CREW | wrong number of technicians, or the same one twice |
| V-SKILL | a technician without the skill at the level needed |
| V-ABSENT | during an absence |
| V-SHIFT | not inside one shift window |
| V-BLACKOUT | during one of the asset's blackouts |
| V-OVERLAP | a technician on two jobs at once |
| V-TRAVEL | not enough time to travel from the depot, between jobs, or back to the depot |
| V-ASSET | two jobs on the same asset at once |
| V-PARTS | a task's parts are not fully reserved |
| V-PARTS-DUP | the same reservation ID used twice |
| V-PARTS-LOC | parts reserved somewhere other than a depot in the asset's region |
| V-PARTS-LEAD | parts from a depot that is not one of the crew's depots, for work starting within a day of the plan being made |
| V-PARTS-ORPHAN | a reservation for a task that is not placed |
| V-STOCK | more reserved at a depot than it has on hand |

A plan is valid only when the validator finds nothing.

### 5.4 Unscheduled reasons

`NO_SKILLED_TECH`, `NO_CAPACITY`, `NO_PARTS`, `ASSET_BLACKOUT`,
`WINDOW_TOO_NARROW`. Reasons other than `NO_CAPACITY` must eventually come with
a certificate the validator can check (AL-602).

### 5.5 Objective

Minimise, in this order of importance:

1. Unplaced work: the sum over unscheduled tasks of `w(criticality) * duration`,
   with weights 16, 8, 4, 2, 1 for criticality 1–5.
2. Lateness: `w(criticality) * max(0, start - due)` in days.
3. Travel minutes.
4. Overtime minutes (once overtime exists, AL-316).

The quality bar P03 is the share of criticality-weighted demand placed, out of
all demand that is not certified infeasible.

## 6. Planner requirements

- Full one-year plan at scale 1 within P01 (600 s on 4 cores), peak memory
  within P02 (12 GiB), quality at or above P03 (98.5%), and zero validator
  violations (P04).
- Same input, seed and worker count gives a byte-identical plan.
- When the deadline passes, the planner returns the best valid plan so far.
- Replanning after a disruption (one technician away for a week; 1,000
  breakdowns in one region) must stay within P05 and P06 and must move as few
  existing assignments as it can.

## 7. Reliability

All functions take one asset's work orders and an observation window
`[start, end)` in minutes. For generated data the window is
`[max(installedAt, 2017-01-01), 0)`.

### 7.1 Failures

A failure is an order with `failure = true` whose `downStart` is inside the
window. An outage that began before the window is not a failure in it.

### 7.2 Downtime and uptime

Every order's `[downStart, downEnd)` is clipped to the window, and the
intervals are merged (overlapping and touching intervals count once). Uptime
is the window length minus merged downtime.

### 7.3 Figures

| Figure | Definition | Units |
|---|---|---|
| MTBF | uptime / failures; null with no failures | hours |
| MTTR | mean of `downEnd - downStart` over failures that finished inside the window; null if none did | hours |
| Failure rate | failures / uptime x 60,000 | per 1,000 hours |
| Ai | MTBF / (MTBF + MTTR); null if either is null | fraction |
| Ao | uptime / window length | fraction |

### 7.4 Renewal intervals

For Weibull fitting, each asset contributes the times between renewals, in
days:

- The first interval starts at installation if the asset was installed inside
  the window. Otherwise the time since the previous renewal is unknown, so the
  stretch up to the first failure is dropped (left truncation).
- Each failure ends an interval (complete) and its repair end starts the next.
- The stretch from the last renewal to the window end is right-censored. If
  the last repair runs past the window end there is no censored stretch.
- PM orders do not renew.

### 7.5 Weibull fit and ground-truth recovery

Two-parameter Weibull by maximum likelihood with right censoring. With `r`
complete intervals, β solves

    sum(t^β ln t) / sum(t^β) - 1/β - (1/r) sum over complete of ln t = 0

over all intervals `t`, and `η = (sum t^β / r)^(1/β)`. No complete intervals
means no fit (null). B10 life is `η (-ln 0.9)^(1/β)`.

Recovery check: generate histories, pool renewal intervals per class, fit, and
compare with the class's generator parameters. At scale 0.2 every one of the
60 classes must land within 5% on both β and η.

### 7.6 Power-law process

For one repairable asset with `n >= 2` failures at times `t_i` days after the
window start and window length `T` days (time-terminated):
`β = n / sum ln(T / t_i)`, `λ = n / T^β`. Fewer than two failures gives null.

### 7.7 Tolerances

Closed-form figures must match the fixtures to 1e-9 relative; iterative fits to
1e-6 relative. Null must be null.

## 8. Spare-parts ledger

### 8.1 Invariants

For every stock row at every moment: `on_hand >= 0`, `reserved >= 0`,
`reserved <= on_hand`. `on_hand` equals the sum of its movements. `reserved`
equals the sum of its active reservations.

### 8.2 Operations

Every operation carries a client-chosen key. Sending the same key again returns
the first answer and changes nothing.

| Operation | Effect | Refusals |
|---|---|---|
| receive | on_hand += qty | INVALID |
| reserve | all lines or none; lines on the same row are summed first | INSUFFICIENT, INVALID |
| release / expire | ACTIVE reservation ends, reserved -= qty | NOT_FOUND, BAD_STATE |
| issue | ACTIVE reservation consumed: on_hand and reserved both -= qty | NOT_FOUND, BAD_STATE |
| transfer | unreserved stock moves between depots in one step | INSUFFICIENT, INVALID |
| adjust | cycle count sets on_hand, never below reserved | SHORTAGE, INVALID |

Every successful operation writes at least one movement; a cycle count that
matches still writes a zero movement.

### 8.3 Reference semantics

`src/ledger/reference.ts` is the single-threaded meaning of every operation.
The checker replays the database's movement log through it.

### 8.4 PostgreSQL implementation

`src/ledger/schema.sql` holds the tables. Each operation is one transaction:
look up the key in `op_results`, lock the affected stock rows in a fixed
order (part, then location), check, write movements, update rows and store
the result. Serialisation failures and deadlocks are retried inside the
ledger, never surfaced as a refusal.

## 9. Concurrency harness

### 9.1 Goal

Show, with 1,000 clients each holding their own connection, that stock never
goes negative and nothing is reserved twice, including while connections are
killed and the server restarts.

### 9.2 History

The driver records every operation with its invoke time, completion time,
outcome (ok, fail, or unknown when the reply never came) and result.

### 9.3 Driver

`src/concurrency/driver.ts` runs each client's loop with operations drawn from
the scenario's mix. Clients share a pool of live reservation IDs so releases,
issues and expiries race each other. A share of operations is re-sent with the
same key to test idempotency.

### 9.4 Checks

| Check | Fails when |
|---|---|
| never-negative | any snapshot (mid-run or final) breaks §8.1 |
| single-transaction | one key's movements are split across the log |
| replay | replaying the log in order through the reference refuses an operation (an oversell or double reservation) or produces different movements |
| final-state | the final stock or reservations differ from the replay |
| acknowledged | a success the client saw is missing from the log, or a refusal it saw is in the log |
| real-time-order | B started after A finished but B is earlier in the log |

Proving that a refusal was justified (no false INSUFFICIENT) needs a
linearisability search and is AL-803.

### 9.5 Scenarios

Sixteen scenarios in `src/concurrency/scenarios.ts`, from a reserve storm on
ten rows to every operation kind with connections being killed. `--self-check`
runs them against the in-memory reference, which must pass all sixteen.

### 9.6 Faults

Killed connections, server restarts, slow commits and lock timeouts are
AL-806..AL-809. Until a scenario's fault is injected it is reported BLOCKED
even if the ledger passes it.

The PostgreSQL server needs `max_connections` of at least 1,010; see
`docs/postgres.md`.

## 10. API and UI

A small HTTP server (`src/server/main.ts`) serves the browser UI and a
read-only API: data summary, technicians, a plan slice by technician range and
time range, and stock. The UI has a week Gantt by technician and a stock
table.

## 11. Budgets

`bench/budgets.json` lists every budget with its limit. A budget counts as
met only when measured at scale 1 on the target machine (4 cores, 16 GB) with
a correct result. `npm run bench` reports MET, MISSED, BLOCKED (with the task
that unblocks it) or NOT ELIGIBLE (smaller scale).
