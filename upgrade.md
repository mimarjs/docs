# Upgrade guide

What changes between Mimar releases, and what to change in your application for each.

> Mimar is in alpha: every release is 0.0.x, and any of them may change an API. Read the section of every release you pass, oldest first.

## Upgrading an application

An application names one version of Mimar in its `package.json`. To move to another, install it, then let the checks show what the new version expects:

```bash
npm install mimarjs@0.0.1-alpha.2
npx mimar types
npm run check
npm test
```

`npx mimar types` rewrites the route types for the browser code (`app/generated/routes`), which can change when routing does. `npm run check` type-checks the whole application, so a changed API shows up as a type error where you use it.

The installed version brings its own guides: `npx mimar docs upgrade` prints this guide as it was for that version, and `node_modules/mimarjs/docs` holds them all.

## What an upgrade does not change

The files the starter gave you (`bootstrap/`, `config/`, `routes/`, the handlers, the pages, the migrations and the tests) are your code from the day the application is created. A release never edits them. When a release changes the starter in a way your application should follow, its section below says what to copy, and the starter's history on GitHub ([mimarjs/mimar](https://github.com/mimarjs/mimar)) shows the change.

## How each release is described

Each release has a section with its changes, and each change says how likely it is to affect you:

- **High:** most applications must change something.
- **Medium:** applications that use the feature must change something.
- **Low:** a rare case, or a change that only shows up in a test.

The framework's changelog lists every change, including fixes that need nothing from you.

## 0.0.1-alpha.1

The first release. There is nothing to upgrade from: create an application with `npx create-mimar@latest` (see [installation](installation.md)).

## Coming from Laravel

Laravel's upgrade guide covers one major version at a time, with an estimate of how long the upgrade takes. Mimar's covers every release, because during the alphas any release may break an API; the impact labels play the part of Laravel's "likelihood of impact".
