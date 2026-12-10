# Performance

Mimar is not sold on raw throughput: it is a TypeScript framework on Node.js, and what it offers is type safety, no build step and fast iteration. Its speed is held to budgets instead. Each budget compares the framework with the plainest Node.js code that does the same work, CI measures every one on each pull request, and a change that goes past one fails. This page gives the budgets, the figures on one machine, how they are measured, and how to measure them yourself. Last, it runs the application of Laravel's public framework benchmark.

![Mimar's performance budgets and the figures measured for each: the request overhead at 2.46x bare node:http's median latency against a budget of 3x, a database-backed request at 127.6% of a hand-written handler's throughput against a floor of 85%, a cold boot of 110.5 ms, 109.9 MB of memory idle, the heap shrinking by 17.3% over 100,000 requests, and a new application's tests in 0.5 s, each within its budget](https://mimarjs.github.io/docs/social/performance.png)

## The budgets

| Budget | Limit | Measured | What is measured |
| --- | --- | --- | --- |
| Request overhead | at most 3x bare `node:http`'s median latency, and a change may slow it by at most 10% | 2.46x: 0.571 ms against 0.232 ms (83,955 and 201,526 requests per second) | A JSON `GET` through the full stack of an `api` route (a provider, the container, the global middleware, routing, the request's scope), against a `node:http` server sending the same JSON |
| The request scope | under 10% of the time the framework adds to a request | 4.5%: 0.31 µs with 50 reads (0.14 µs for a scope opened and not read), against the 6.95 µs the framework adds | The time a scope adds to a request, opened and read up to 50 times, against the same handler without it, in one process; compared with the time the framework adds to a request over bare `node:http` |
| Database-backed request | at least 85% of a hand-written handler's throughput | 127.6%: 8,541 against 6,696 requests per second | The latest 20 of 200 posts with their author (two queries) from PostgreSQL, as JSON, against `node:http` and a `pg` pool running the same queries and sending the same JSON |
| Cold boot | under 400 ms with the optimize manifest | 110.5 ms (111.9 ms without the manifest) | From starting `node app.ts serve` to the line it prints when it listens, `APP_ENV=production`, the built package |
| Memory | under 120 MB idle; the heap grows under 10% over 100,000 requests | 109.9 MB idle; the heap shrank by 17.3% | The database application's resident memory after boot, and its heap after a full garbage collection, before and after 100,000 requests |
| Type checking | within 20% of the recorded figures | 0.37 s for 20 models, 0.56 s for 100, 1.7 s for 300 | `tsc --noEmit` on a generated application of 20, 100 and 300 models, each with four relationships, three handlers, a validated input and page props |
| A new application's tests | under 10 s | 0.5 s | `npm test` in a new application, on SQLite: the base application and each starter kit |

A limit has a tolerance for the noise of a shared machine: 10% for the request overhead, the scope, the cold boot and a new application's tests, 5% for the database request and memory, 20% for type checking. A figure past its limit but within the tolerance warns; beyond it, CI fails. The budgets and their history are in `benchmarks/budgets.json` in the framework's repository. A change that needs a looser budget changes that file, with a line saying why.

Two figures need a word. The hand-written database handler turns each timestamp into a `Date`, as `pg` does by default, while Mimar sends the text the database returned and makes an instant only when code asks for one; that is how the framework passes the handler it is measured against. And the memory budget checks the heap after a full garbage collection, not the resident memory, which grows as V8 enlarges its heap under load (190.7 MB after the first 1,000 requests, 233.6 MB after 100,000 more) while what is live does not.

CI's runners are shared machines, so CI compares servers that run side by side on the same runner (the ratios), measures the scope's cost in one process, and gives the absolute figures (milliseconds, megabytes) their tolerance. Type checking compares the instantiations and types `tsc` counts, which are the same on every machine; seconds are compared only on the machine that recorded them.

The request overhead's ratio also depends on the runner's CPU, more than on its load: the same code measures 2.2x on an AMD EPYC 9V45, 2.5x on an Intel Xeon 6975P-C, 3x to 3.3x on an Intel Xeon 8573C or an AMD EPYC 9V74, and 3.3x to 3.8x on an AMD EPYC 7763, and GitHub hands out all of them. So CI does not hold the ratio it measures to 3x. It measures each change against the commit the change is based on, on the same runner: the change may slow the framework's median latency by at most 10%, and the base commit's recorded ratio, from the machine below, scaled by the change, must stay within 3x. With no change to measure, that comparison reads between -6% and +5% from run to run. A cost added to each request reads smaller on the CPUs where the framework is slowest: one that slows it by 15% on the machine below measured 6% to 9% on an AMD EPYC 7763.

## How it is measured

- **Each server runs in its own process**, started as an application starts: `node app.ts serve`, with `APP_ENV=production` and logging off.
- **The load generator** (`benchmarks/load.ts`) runs in two worker threads of the harness process, on the same machine. It keeps 50 connections open, each sending one `GET` and waiting for the whole response before the next (a closed loop, HTTP/1.1 keep-alive, no pipelining, no compression). It records each latency in nanoseconds, so sub-millisecond latencies compare exactly, and it never limits a bare `node:http` server.
- **A warm-up, then a measured run**: 3 seconds of requests that are not recorded, then 10 seconds that are.
- **Servers compared with each other are measured in rounds**: all are started, then each is loaded in turn, three times over, so that a change in the machine's load falls on each of them alike. Each figure is the median of the three rounds.
- **The request overhead is measured in interleaved batches**: after a warm-up, the servers take turns in one-second batches, 30 rounds of them (as many seconds as three 10-second runs), in an order that changes every round so that each server runs in each place as often. The ratio is taken within each round, and the figure is the median of those ratios. The recorded figure, 2.46x, was measured in rounds before this method; on the same machine the batches give 2.41x to 2.46x.
- **The scope's cost is measured in one process** (`benchmarks/http/scope-cost.ts`): a minimal handler runs in batches of 2,000 requests, alternately within a scope and without one, and the figure is the median difference over 101 rounds, after a warm-up. The machine's load moves both halves of a round alike, which it does not do to two servers loaded one after the other. The same pairs over HTTP are in the result file as well, for reading.
- **Each result file records** the Node version, the machine, the method and the date next to its figures, in `benchmarks/results/`. Results are compared only with results from the same machine.
- **CI** runs the same commands with a 2-second warm-up and 5-second runs (15 one-second rounds for the request overhead), on a GitHub-hosted Ubuntu runner with PostgreSQL 17 in a service container. For the request overhead it checks out the commit the change is based on beside the change, and loads that commit's application, on its own framework, in the same rounds.

## The machine

The figures on this page were measured on 2026-12-07 (UTC) on:

| | |
| --- | --- |
| Machine | Apple M4, 10 cores (4 performance, 6 efficiency), 16 GB |
| Operating system | macOS 27.2.1 |
| Node | 26.14.0 |
| TypeScript | 7.0.2 |
| PostgreSQL | 18.4, on the same machine |
| MySQL | 8.4.7, on the same machine |
| Mimar | 0.0.1-alpha.1 and the changes since, from the framework's `main` branch |

The machine was not idle: other applications ran on it. That is one reason the compared servers are measured in rounds.

## Reproducing

From a clone of the framework's repository, with Node 26 and pnpm:

```bash
pnpm install
pnpm build
```

The database benchmarks make and drop their own `bench_*` tables in the database they are given:

```bash
export BENCH_POSTGRES_URL=postgres://user:password@127.0.0.1:5432/database
export BENCH_MYSQL_URL=mysql://user:password@127.0.0.1:3306/database
```

Then each benchmark writes its file in `benchmarks/results/`:

```bash
pnpm bench overhead
pnpm bench scope
pnpm bench database
pnpm bench boot
pnpm bench memory
pnpm bench laravel
pnpm bench:typecheck --sizes 20,100,300
```

`pnpm bench:check` compares the results with the budgets, and `pnpm bench:typecheck --check` measures the recorded sizes again. `BENCH_WARMUP_SECONDS`, `BENCH_DURATION_SECONDS` and `BENCH_ROUNDS` shorten or lengthen a run, and the result file records them. `BENCH_BASE`, a checkout of another commit with its dependencies installed, makes `pnpm bench overhead` measure the framework against that commit's as well, and `pnpm bench:check` then judges the change, as on CI:

```bash
git worktree add ../base main
pnpm --dir ../base install
BENCH_BASE=../base pnpm bench overhead
```

A new application's tests are timed in its folder, against the framework you built:

```bash
node path/to/framework/benchmarks/application-tests.ts
```

## Laravel's benchmark application

In December 2026 Laravel published a benchmark of seven frameworks serving the same small API (the [repository](https://github.com/laravel/laravel-framework-benchmarking-2026) and Laravel's [write-up](https://laravel.com/blog/laravel-rust-benchmark)): a feed of chirps, 50 a page, each with its author, and one chirp with its author, from MySQL with 10 authors and 200 chirps. `benchmarks/laravel/` is that application written for Mimar, with the same tables, data, routes and responses, and `pnpm bench laravel` loads it with the benchmark's mix of requests: half the first page of the feed, 20% the second page, 10% the first page again by its link, and 20% single chirps.

On the machine above, one Mimar process, with MySQL on the same machine:

| Measured | Result |
| --- | --- |
| 50 connections | 6,234 requests per second; 7.2 ms median, 28 ms at the 99th percentile |
| 1 connection | 0.27 ms median, 1.7 ms at the 99th percentile |
| Memory after the run | 154 MB resident |

Laravel's own figures, from its write-up, for the best 10-second window of a load rising from 1 to 2,000 requests per second:

| Framework | Requests per second | p50 | p99 | Memory |
| --- | --- | --- | --- | --- |
| Laravel Rust | 1,774 | 65 ms | 137 ms | 179 MB |
| Rocket | 1,623 | 110 ms | 213 ms | 146 MB |
| Beego | 1,596 | 275 ms | 940 ms | 159 MB |
| Laravel Go | 1,294 | 120 ms | 299 ms | 380 MB |
| Rails | 253 | 121 ms | 283 ms | 252 MB |
| Django | 183 | 689 ms | 987 ms | 147 MB |
| Laravel PHP | 97 | 1,995 ms | 2,707 ms | 481 MB |

The two tables do not compare figure for figure, and this page does not rank Mimar among them:

- **Different machines.** Laravel's applications each ran on one virtual CPU with 4 GB on Laravel Cloud, MySQL on its own 4 GB server, and k6 on a third machine with two virtual CPUs. Here, the application, MySQL and the load generator share one laptop, so there is no network between them, and its cores are faster than a cloud virtual CPU.
- **Different load.** k6 raised the rate of new requests whatever the server did, and Laravel's figure is the busiest 10 seconds without a failure. Here, 50 connections each wait for a response before sending the next request, so the server is never sent more than it can answer, and latency stays low.
- **One process.** Mimar ran as one Node.js process, which runs the application's code on one core. Laravel PHP ran four Octane workers.
- **The same work, a different JSON.** Mimar's responses have the same rows and pagination, with Mimar's camel-cased keys (`authorId`, `createdAt`) and its paginator's fields.

The comparison that holds is the one the budgets make: Mimar against hand-written Node.js code doing the same work, measured the same way on the same machine.
