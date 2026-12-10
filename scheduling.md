# Task scheduling

The scheduler runs work at set times: pruning old rows every night, rebuilding a sitemap every hour, sending reminders on weekday mornings. The tasks are defined in code, in `app/console/schedule.ts`, and one cron entry on the server runs them: `npx mimar schedule:run`, every minute.

```ts
// app/console/schedule.ts
import { defineSchedule } from 'mimarjs/schedule'
import { pruneSessions } from 'app/console/commands/prune-sessions'
import { BuildSitemap } from 'app/jobs/build-sitemap'

async function refreshRates() {
    // fetch the exchange rates and cache them
}

export const schedule = defineSchedule((schedule) => {
    schedule.command(pruneSessions).daily()
    schedule.job(BuildSitemap, { full: false }).hourly().onOneServer()
    schedule.call('refresh-rates', refreshRates).everyFiveMinutes().withoutOverlapping()
    schedule.exec('pg_dump', ['--file', 'storage/backup.sql', 'blog']).dailyAt('03:00').environments('production')
})
```

The file is found at startup, like commands and jobs. Its callback runs then, so it can read [configuration](configuration.md). `npx mimar schedule:list` shows the tasks and when each runs next.

## Defining tasks

| Task | Runs |
| --- | --- |
| `schedule.command(pruneSessions, { args: ['--days=7'] })` | A [console command](console.md), by its definition, with arguments and flags as on the command line |
| `schedule.job(BuildSitemap, { full: true })` | Dispatches a [job](queues.md) to its queue, with its payload, checked like any dispatch. A worker runs it; on the `sync` connection it runs at once |
| `schedule.call('refresh-rates', refreshRates)` | Calls a function, in the scheduler's process |
| `schedule.exec('pg_dump', ['--file', path])` | Runs a program in the application's folder, with no shell: the arguments are an array, never parsed |

A command is given by its definition, not its name, so a command that does not exist is a type error. The command and the job must be registered: found in `app/console/commands/` and `app/jobs/`, or added with `app.add()`. Otherwise the application stops at startup and says so.

Each task has a name, which `schedule:list` shows, `schedule:test` takes and the locks are keyed by. A command's name is its name and arguments (`sessions:prune --days=7`), a job's is its name, a program's is the program and its arguments, and `call()` is given one. `.name('nightly-backup')` gives another. Two tasks of one name stop the application at startup.

A task with no frequency runs every minute. The tasks due in a minute run together. Each runs in a unit of work of its own, as a command does, and its log lines carry `schedule.task`. A task that throws, or a command or program that exits with another code than 0, has failed. Its error is [reported](errors.md), and the other tasks go on. A command's or a program's output is dropped; when it fails, the end of its output goes in the failure's message.

## Frequencies

| Method | Runs | Cron |
| --- | --- | --- |
| `everyMinute()` | Every minute | `* * * * *` |
| `everyTwoMinutes()`, `everyFiveMinutes()`, `everyTenMinutes()`, `everyFifteenMinutes()`, `everyThirtyMinutes()` | Every 2, 5, 10, 15 or 30 minutes | `*/5 * * * *` |
| `hourly()` | At the start of every hour | `0 * * * *` |
| `hourlyAt(17)` | At 17 minutes past every hour | `17 * * * *` |
| `daily()` | At midnight | `0 0 * * *` |
| `dailyAt('13:00')` | Every day at 13:00 | `0 13 * * *` |
| `twiceDaily(1, 13)` | At 01:00 and 13:00 (the default hours) | `0 1,13 * * *` |
| `weekly()` | At midnight on Sundays | `0 0 * * 0` |
| `weeklyOn('monday', '08:00')` | On Mondays at 08:00 | `0 8 * * 1` |
| `monthly()` | At midnight on the 1st | `0 0 1 * *` |
| `monthlyOn(4, '15:00')` | On the 4th at 15:00. A month without the day is skipped | `0 15 4 * *` |
| `quarterly()` | At midnight on January, April, July and October 1st | `0 0 1 1-12/3 *` |
| `yearly()` | At midnight on January 1st | `0 0 1 1 *` |
| `cron('*/20 9-17 * * 1-5')` | What the expression says | |
| `everySecond()`, `everyTenSeconds()`, `everyThirtySeconds()` | Within each minute the rest allows, at those seconds | `* * * * *` |

A frequency sets some fields of the task's cron expression and leaves the others, so frequencies and the day constraints below combine: `weekdays().dailyAt('08:00')` is `0 8 * * 1-5`. A day of the week is 0 (Sunday) to 6, or its name.

`cron()` takes the five fields: minute, hour, day of month, month, day of week. A field can hold a list (`1,15`), a range (`9-17`), a step (`*/10`, `5-50/15`), month and day names (`JAN`, `MON-FRI`), and `L` for the last day of the month. When both day fields are set, either one matching is enough, as in cron. The nicknames `@hourly`, `@daily`, `@weekly`, `@monthly` and `@yearly` work too. An expression that cannot be read stops the application at startup, naming the field.

Tasks that repeat within a minute keep `schedule:run` running until the minute ends. A run still going at its next second skips that turn.

## Constraints

| Method | Runs only |
| --- | --- |
| `weekdays()`, `weekends()` | Monday to Friday; Saturday and Sunday |
| `days('monday', 'thursday')` | On those days |
| `between('09:00', '17:00')` | Between those times of day, both included. `between('22:00', '06:00')` runs through the night |
| `unlessBetween('12:00', '13:00')` | Outside those times |
| `when(() => featureEnabled())` | When the check gives true. It may be async, and is asked each time the task is due |
| `skip(() => holiday())` | When the check gives false |
| `environments('production', 'staging')` | When `APP_ENV` is one of these |

## Time zones

A task's times are read in `APP_TIMEZONE`, UTC by default. `.timezone('Europe/Paris')` reads them in another zone:

<!-- setup
import type { Schedule } from 'mimarjs/schedule'
import { sendReminders } from 'app/console/commands/send-reminders'
declare const schedule: Schedule
-->
```ts
schedule.command(sendReminders).weekdays().dailyAt('08:00').timezone('Europe/Paris')
```

**On the days the clock changes, a task at set hours runs once.** A task at set hours is one whose hour field is not `*`: `dailyAt()`, `weeklyOn()`, `cron('30 2 * * *')`. When the clock goes forward, a time that does not exist that day runs at the first minute after the gap: a task at 02:30 in Paris runs at 03:00 on the last Sunday of March. When the clock goes back, a time that comes twice runs the first time only.

A task whose hour field is `*`, or a step of it, follows the clock as it is: `hourly()`, `everyFiveMinutes()`, `cron('0 */2 * * *')`. It has no runs in the hour that is skipped, and runs in both passes through the hour that repeats, since an hour passes each time.

UTC has no changes, so a task that must run at even intervals all year is simplest kept in UTC.

## Preventing overlaps

`withoutOverlapping()` skips a run while the last one is still going:

<!-- setup
import type { Schedule } from 'mimarjs/schedule'
declare const schedule: Schedule
declare function refreshRates(): Promise<void>
-->
```ts
schedule.call('refresh-rates', refreshRates).everyMinute().withoutOverlapping({ expiresAfter: '10 minutes' })
```

The task holds a [cache lock](cache.md#locks) while it runs. Should the process die without releasing it, the lock frees itself after `expiresAfter`, 24 hours by default.

## Running on one server

With the scheduler running on several servers, `onOneServer()` runs a task on one of them each time it is due: the first to take its lock for that minute.

<!-- setup
import type { Schedule } from 'mimarjs/schedule'
import { BuildSitemap } from 'app/jobs/build-sitemap'
declare const schedule: Schedule
-->
```ts
schedule.job(BuildSitemap, { full: true }).daily().onOneServer()
```

Both protections keep their locks in the default cache store, so the servers must share it: `CACHE_STORE=database` or `redis`. With `memory`, each `schedule:run` keeps its locks to itself, so they protect nothing; with `file`, each server does. The schedule commands warn when that is so.

## Hooks

| Method | Runs |
| --- | --- |
| `pingBefore(url)` | A GET request to `url` before the task, for a monitoring service |
| `before(() => …)` | Before the task. If it throws, the task does not run and has failed |
| `onSuccess(() => …)` | When the task succeeded |
| `onFailure((error) => …)` | When it failed, with the error |
| `after(() => …)` | After the task, whether it succeeded or failed |
| `thenPing(url)` | A GET request to `url` after the task |

They run in that order, in the task's unit of work. A hook or a ping that fails is reported, and does not change whether the task succeeded.

## Running the scheduler

On a server, add one cron entry that runs `schedule:run` every minute:

```bash
* * * * * cd /path/to/app && npx mimar schedule:run >> /dev/null 2>&1
```

`schedule:run` runs the tasks due in the current minute, waits for them, and exits with code 1 if one failed. A task that takes longer than a minute is still running when the next minute's `schedule:run` starts, so give it `withoutOverlapping()`. Work that takes long belongs on a queue: schedule a job, and let a worker run it.

In a container, or while developing, `npx mimar schedule:work` runs the schedule each minute until it is stopped, in one process. `mimar dev` does not run the schedule: start `schedule:work` beside it when you want the tasks to run.

| Command | Does |
| --- | --- |
| `schedule:run` | Runs the tasks due this minute |
| `schedule:work` | Runs each minute as it starts, until Ctrl+C or SIGTERM, then waits for the tasks running |
| `schedule:list` | Lists the tasks: their expression, name and next run |
| `schedule:test <name>` | Runs one task now, whatever its frequency and constraints, and shows its output. `withoutOverlapping()` still holds |

## Testing

`app.runSchedule(at)` runs what is due at an instant, as `schedule:run` would in that minute, and gives the names of the tasks that ran:

```ts
import assert from 'node:assert/strict'
import { queue } from 'mimarjs/queue'
import { BuildSitemap } from 'app/jobs/build-sitemap'
import { test } from 'app/tests/setup'

test('the sitemap is rebuilt every hour', async (app) => {
    const queued = queue.fake([BuildSitemap])
    const ran = await app.runSchedule('2026-12-07T10:00:00Z')
    assert.ok(ran.includes('sitemap.build'))
    queued.assertDispatched(BuildSitemap, (payload) => payload.full === false)
})
```

The instant needs its offset or zone, such as `'2026-12-25T08:00:00+01:00'`. With none, `runSchedule()` uses the application's clock, which a test can move. A task that fails is reported, not thrown, and is in the list.

## What it does not do

- No events for a task starting or finishing: the hooks are the way to react to them, and the `mimar:schedule.task` [tracing channel](#watching-the-tasks) is the way to watch them all.
- No running a task in the background or in a process of its own: the tasks due run together in `schedule:run`'s process. Long work goes on a queue.
- No sending a task's output to a file or by mail. A command that should keep a record writes to the [log](logging.md).
- A command is given by its definition, so the framework's own commands cannot be named, except `workflow:recover` and `workflow:prune`, which `mimarjs/workflow` exports as `workflowRecover` and `workflowPrune` ([Workflows](workflows.md#stranded-runs)). Run another as a program: `schedule.exec(process.execPath, ['main.ts', 'queue:prune-failed'])`.

## Watching the tasks

Every due task the scheduler runs or skips is traced on the `mimar:schedule.task` channel, for a metrics or monitoring package to subscribe to. `scheduleTaskChannel` is that channel; the event carries the task's name, and when the trace ends, its `outcome` (`ran`, `skipped` or `failed`) and the `failure` of one that failed:

```ts
import { scheduleTaskChannel } from 'mimarjs/schedule'

scheduleTaskChannel.subscribe({
    start() {},
    end() {},
    asyncStart() {},
    asyncEnd(event) {
        if (event.outcome === 'failed') console.error(`Task ${event.task} failed`, event.failure)
    },
    error() {},
})
```

## Reference

From `mimarjs/schedule`:

| Name | What it does |
| --- | --- |
| `defineSchedule` | Defines the tasks: the callback adds them with `command()`, `job()`, `call()` and `exec()` |
| `scheduleTaskChannel` | The diagnostics channel that traces each due task; see Watching the tasks |
| `ScheduledTask` | What `command()`, `job()`, `call()` and `exec()` give back: the frequencies, constraints and hooks above are its methods |
| `Scheduler` | Finds the tasks due and runs them, for `schedule:run`, `schedule:work`, `schedule:list` and `schedule:test`. The framework creates it; an application rarely needs it. A test uses `app.runSchedule()` |
| `CronExpression` | Reads a cron expression: `new CronExpression('0 8 * * 1-5').next(instant, 'Europe/Paris')` gives the next run, and `isDue()` says whether an instant matches |
| `isSchedule(value)` | Whether a value is a schedule made by `defineSchedule` |
| `CronExpressionError` | Thrown when a cron expression cannot be read, naming the field |
| `InvalidScheduleError` | Thrown when a schedule is defined with something it cannot run, or a frequency that does not exist |
| `TaskFailedError` | The error of a command or program that exited with another code than 0 |

| Type | Describes |
| --- | --- |
| `Schedule` | What the callback of `defineSchedule` receives, with `command()`, `job()`, `call()` and `exec()` |
| `ScheduleDefinition` | A schedule made by `defineSchedule`: what `app/console/schedule.ts` exports, or `app.add()` takes |
| `ScheduledTaskInfo` | A task as `schedule:list` shows it: name, kind, expression, time zone and whether it holds the overlap and one-server locks |
| `ScheduleTaskEvent` | What the `mimar:schedule.task` channel publishes for each task |
| `TaskOutcome` | How a task that was due ended: `ran`, `failed` or `skipped`, with the reason and the milliseconds it took |
| `TaskAction` | What a task runs: a command, a job, a function or a program |
| `TaskCheck` | What `when()` and `skip()` take: a boolean, or a function giving one, which may be async |
| `Weekday` | A day of the week: 0 (or `'sunday'`) to 6 (or `'saturday'`) |
| `ScheduleRunOptions` | What a `Scheduler` run takes: a `signal` that stops it, and a `log` that gets a line for each task |
| `SchedulerOptions` | What `new Scheduler()` takes. For a test of the framework itself |

## Coming from Laravel

The schedule lives in `app/console/schedule.ts` instead of `routes/console.php`, and the methods have Laravel's names. A command is given by its definition rather than a string, so a missing one is caught by the type checker. `Schedule::call()` needs a name, which Laravel asks for only with `onOneServer()` and `withoutOverlapping()`. `withoutOverlapping(10)` is `withoutOverlapping({ expiresAfter: '10 minutes' })`. There is no `runInBackground()`, since the tasks due already run together. `evenInMaintenanceMode()`, `sendOutputTo()`, `emailOutputTo()`, the schedule events and `schedule:interrupt` are not there. `schedule:test` takes the task's name as an argument.
