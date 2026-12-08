# Deployment

A Mimar application runs on the server as it runs on your machine: `node main.ts`. There is no server build. Node 26 runs the TypeScript as it is, so the server needs the repository, its production dependencies, and the frontend that `npm run build` writes.

## What goes on the server

| Part | Where it comes from |
| --- | --- |
| The repository | Your checkout, at the release's commit |
| `node_modules` | `npm ci --omit=dev`: the production dependencies only |
| `public/build` | `npm run build`, which needs the development dependencies (Vite), so it runs in CI or in a build stage |
| `bootstrap/ssr` | `npm run build` too, when pages are [rendered on the server](inertia.md#server-side-rendering) |

The server needs Node 26 and whatever the application connects to: its database, Redis if it uses it.

## Releasing

Each release runs these steps, in order:

```bash
npm ci --omit=dev
npm run build            # where the development dependencies are: CI, or a build stage
npx mimar optimize
npx mimar migrate --force
npx mimar queue:restart  # workers finish their jobs, stop, and their supervisor starts them on the new code
```

Then restart the web processes. Each stops gracefully, so a rolling restart serves every request. Migrate before the web processes start: with `SESSION_DRIVER=database` and web routes, `serve` refuses to start while the database says the sessions table is missing.

## Optimization

`npx mimar optimize` writes `bootstrap/cache/manifest.ts`, the list of every file [discovery](lifecycle.md#booting) imports: the models, jobs, events, listeners, commands, workflows, features, mail, notifications, schedule, seeders, factories and `config/` files. A boot with `APP_ENV=production` imports those files from the manifest instead of walking the folders, and registers the same application.

The manifest is a list of files, so a file added after `optimize` ran is not seen in production, and a file deleted since stops the boot with a message saying to run `optimize` again. Run it on every release. Other environments never read it, so it cannot hide a new file while you develop.

| Command | What it does |
| --- | --- |
| `npx mimar optimize` | Writes the manifest, then runs the optimize command of each package that has one |
| `npx mimar optimize:clear` | Removes the manifest, clears the default cache store, then runs the clear command of each package that has one |
| `--except=discovery,cache` | Skips tasks of either command, named by key or by command |

A package adds its own tasks from its provider with [`app.optimizes()`](providers.md#optimizing). `npx mimar about` says, under Cache, whether discovery is cached.

## The environment

The server's environment, or a `.env` file beside `main.ts`, holds at least:

| Variable | Value |
| --- | --- |
| `APP_ENV` | `production` |
| `APP_KEY` | A key of its own, made with `npx mimar key:generate --show` and kept secret. Never share one between two applications: each would read the other's cookies of the same name, signed links and encrypted values |
| `APP_URL` | The address users reach the application at: `https://shop.example.com`. A request for another host, other than its subdomains, is answered 400 ([Middleware](middleware.md#hosts)) |
| `DATABASE_URL` | `postgres://shop:secret@db.internal:5432/shop`, or stay on SQLite with the file on a disk that outlives releases |
| `SERVER_HOST` | `0.0.0.0` in a container, so that the platform's network reaches it |
| `TRUSTED_PROXIES` | The load balancer's addresses, so that the scheme, host and client address come from its `X-Forwarded-*` headers. With `*`, only the connecting proxy is trusted: the client address is the last `X-Forwarded-For` entry; behind more than one proxy, list their addresses. An entry that is not an IP address is never used. A request handed to `app.fetch()` comes with no peer address: it reads as `127.0.0.1`, and its forwarded headers are never believed |

A `Host` or trusted `X-Forwarded-Host` header that is not a host name or address with an optional port is answered 400.

`APP_DEBUG` stays `false`: with it, error pages show stack traces and configuration. The application refuses to start when the environment is incomplete or contradictory, and lists every problem at once. See [Configuration](configuration.md) for the rest.

## The processes

One program plays every part:

| Process | Command | How many |
| --- | --- | --- |
| Web | `node main.ts` | Any number, behind a load balancer |
| Queue workers | `node main.ts queue:work` | As many as the jobs need |
| Scheduler | `node main.ts schedule:run` from cron each minute, or one `node main.ts schedule:work` | One, or more with [single-server tasks](scheduling.md) |
| WebSockets | `node main.ts reverb:start` | When the application [broadcasts](broadcasting.md) through Reverb |

A process keeps nothing a request needs in memory: sessions, cache, queues and locks are in the database or Redis. So any number of web processes can run, and any of them can answer any request.

### Stopping gracefully

On SIGTERM a web process stops accepting connections, lets requests in flight finish for up to `SERVER_SHUTDOWN_TIMEOUT` (20 seconds), answers what is still running with 503, closes its connections and exits. A worker finishes its job and exits. Set your platform's stop timeout a little above `SERVER_SHUTDOWN_TIMEOUT`.

### Health checks

The [health route](health.md) answers `/up` before any middleware: point the load balancer's and the platform's probes at it, and add checks of the database, the cache and the queue.

### Several processes on one machine

One Node process runs your code on one CPU core. On a server of its own, `node main.ts serve --workers=auto` starts one process per core, all serving the same port:

```bash
node main.ts serve --workers=auto    # or SERVER_WORKERS=auto, or a number
```

The first process starts the others and serves nothing itself. It starts another in place of one that exits, stops them all if one cannot start (the port is taken, the configuration is wrong), and on SIGTERM stops each gracefully. Ticks that run in the server (`tick()`) run in every one of them. On a container platform, run one process per container and let the platform add containers: it restarts and spreads them better. `mimar dev` always runs one.

## Writable paths

The application writes to `storage/`: logs, files on the `local` disk, sessions and cache on the `file` driver, maintenance mode. Everything else can be read-only, with two exceptions:

- SQLite writes its file and two files beside it, so its folder (`database/`) must be writable;
- uploads go through `mimar-uploads` in the system's temporary folder while a request reads them.

## On a container platform

One image runs every process; only the command differs. A new application comes with a `Dockerfile`, a `.dockerignore` and a `compose.yaml`. The `Dockerfile` is a multi-stage build that keeps Vite and the other development dependencies out of the image:

```dockerfile
# Build the frontend with every dependency.
FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Run with the production dependencies, as a user that may write storage/ only.
FROM node:26-slim
WORKDIR /app
ENV APP_ENV=production SERVER_HOST=0.0.0.0 SERVER_PORT=8000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
COPY --from=build /app/public/build public/build
COPY --from=build /app/bootstrap/ssr bootstrap/ssr
RUN node main.ts optimize && chown -R node:node storage
USER node
EXPOSE 8000
CMD ["node", "main.ts"]
```

The `.dockerignore` keeps local files out: dependencies, `.env`, what the build makes, the SQLite database and what `storage/` collected:

```text
.git
node_modules
.env
.env.backup
.env.production
.mimar
public/build
public/hot
public/storage
bootstrap/ssr
bootstrap/cache
database/*.sqlite*
storage/app/private/*
storage/app/public/*
storage/framework/*
storage/logs/*
!storage/**/.gitignore
```

The image carries the server bundle of the pages, so `INERTIA_SSR=true` turns on [server-side rendering](inertia.md#server-side-rendering) without another build. `optimize` runs during the build, where the environment is incomplete; it warns about what is missing and writes the manifest. The `Dockerfile` above installs with npm. In an application made with pnpm, Yarn or Bun, the installer writes that package manager's lockfile and commands instead, and puts the package manager into the image at the version that made the application.

`compose.yaml` runs the web process, a worker, the scheduler and PostgreSQL:

```yaml
x-app: &app
  build: .
  environment:
    APP_KEY: "${APP_KEY:?Set APP_KEY in your shell or .env, for example from npx mimar key:generate --show}"
    APP_URL: http://localhost:8000
    DATABASE_URL: postgres://mimar:secret@postgres:5432/mimar
  volumes:
    - storage:/app/storage
  depends_on:
    postgres:
      condition: service_healthy

services:
  web:
    <<: *app
    ports:
      - "8000:8000"
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:8000/up').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
      interval: 10s
    stop_grace_period: 30s
  worker:
    <<: *app
    command: ["node", "main.ts", "queue:work"]
    stop_grace_period: 30s
  scheduler:
    <<: *app
    command: ["node", "main.ts", "schedule:work"]
  postgres:
    image: postgres:18
    environment:
      POSTGRES_DB: mimar
      POSTGRES_USER: mimar
      POSTGRES_PASSWORD: secret
    volumes:
      - postgres:/var/lib/postgresql
    healthcheck:
      test: ["CMD", "pg_isready", "-U", "mimar"]
      interval: 5s

volumes:
  storage:
  postgres:
```

Run the migrations as a step of each release, before the new web processes start:

```bash
docker compose run --rm web node main.ts migrate --force
```

On a managed platform the same image runs as three services, and the release step runs the migration command once.

## On a virtual machine

The release goes into a folder of its own, `/srv/shop/releases/<time>`, with `storage/` and `.env` linked in from `/srv/shop/shared`, and `/srv/shop/current` pointing at it once the steps above ran. systemd keeps the processes running:

```ini
# /etc/systemd/system/shop-web.service
[Unit]
Description=Shop web
After=network.target

[Service]
User=shop
WorkingDirectory=/srv/shop/current
ExecStart=/usr/bin/node main.ts serve --workers=auto
Restart=always
KillSignal=SIGTERM
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
```

`shop-worker.service` is the same with `ExecStart=/usr/bin/node main.ts queue:work`. The scheduler is a cron line for the same user:

```text
* * * * * cd /srv/shop/current && /usr/bin/node main.ts schedule:run >> /dev/null 2>&1
```

A reverse proxy in front ends TLS and serves the built files. With nginx:

```nginx
server {
    listen 443 ssl;
    server_name shop.example.com;
    root /srv/shop/current/public;

    location /build/ {
        expires max;
        access_log off;
    }

    location / {
        try_files $uri @app;
    }

    location @app {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
    }
}
```

With `TRUSTED_PROXIES=127.0.0.1` the application believes those headers. After the release steps, `systemctl restart shop-web` restarts the web processes and `queue:restart` the workers.

## Hardening with the permission model

Node can limit what the process may touch. The application runs under it with read access to its folder, write access to `storage/`, read and write access to the folder uploads go through, and the network:

```bash
node --permission \
    --allow-fs-read=/app \
    --allow-fs-write=/app/storage \
    --allow-fs-read='/tmp/mimar-uploads/*' \
    --allow-fs-write='/tmp/mimar-uploads/*' \
    --allow-net \
    main.ts
```

Node gives a folder's contents only to a path that is a folder when the process starts. The uploads folder is made by the first upload, so it is given with `/*`, quoted to keep the shell from expanding it. Without read access, the folder of each upload could not be removed after the response. Where `TMPDIR` is set, the uploads folder is in it instead of `/tmp`.

| The process | Also needs |
| --- | --- |
| `queue:work` | `--allow-worker`: each worker watches its jobs from a thread |
| `serve --workers` | `--allow-child-process` |
| Server-side rendering | `--allow-worker`: pages render in threads |
| A schedule with `exec` tasks | `--allow-child-process` |
| SQLite | `--allow-fs-write=/app/database` |

A file the application may not write fails with `ERR_ACCESS_DENIED`, which is logged like any error. Node 26 marks `--allow-net` as experimental and says so once when the process starts. Versions of Node after 26 also hide the environment from a process under `--permission`, so the application would find no `APP_KEY`; on those, add `--allow-env='*'`, or one `--allow-env` for each variable the application reads.

## Support

`npx mimar about` on the server shows the versions, the environment, the drivers, whether discovery is cached, the providers, the services and what was discovered; `--json` gives it to a tool or a support request. See [Configuration](configuration.md#seeing-the-application).

## Coming from Laravel

The release steps are Laravel's: install, build, `optimize`, `migrate --force`, `queue:restart`. Laravel's `optimize` caches configuration, events, routes and views; here routes and configuration are code that loads quickly, so `optimize` caches what discovery finds, which is Laravel's `event:cache` and package manifest in one file. `optimize:clear` and `--except` work as Laravel's, and a package's `app.optimizes()` is Laravel's `$this->optimizes()`. PHP-FPM's pool of workers is `serve --workers`, and Nginx proxies to the port instead of passing to FastCGI.
