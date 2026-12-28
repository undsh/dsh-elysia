# dsh-elysia

[![npm version][npm-version-src]][npm-version-href]
[![npm downloads][npm-downloads-src]][npm-downloads-href]
[![bundle][bundle-src]][bundle-href]
[![JSDocs][jsdocs-src]][jsdocs-href]
[![coverage][coverage-src]][coverage-href]
[![License][license-src]][license-href]

✨ **dsh-elysia** integrates [Elysia](<https://elysiajs.com/>) into the DeepSeek Harness plugin host. Elysia is an ergonomic, type-safe Web framework with schema-driven request validation and type inference. Cordis manages registration and disposal. It runs on the existing Node.js host: no Bun and no additional server.

[中文](<README.md>) · English

## 📦 Install

```sh
pnpm add dsh-elysia elysia@1.4.30
```

> Requires DSH 0.4.x (`>=0.4.0-rc.1 <0.5.0`) and Cordis 4.3. Uses Elysia **1.4.30** and `@elysiajs/node` **1.4.5**. The host must provide `webServer` before activation; plugins must not call `listen`.

<details>
<summary>Are you an AI?</summary>

Run <code>npx skills add omdsh-dev/dsh-elysia --skill dsh-elysia -y</code> to install the skill. Ask your owner which agents need to be supported and use <code>--agent</code> to avoid installing unnecessary agent directories.

</details>

## Features

- **Native Elysia**: native context, handlers, parameters, lifecycle hooks, `t.Object` validation, and chaining.
- **Host routing**: string paths infer host exact/prefix matching; Elysia handles actual routing and validation.
- **Context and options**: read the activation's Cordis Context and configuration from handlers or the service.
- **Lifecycle cleanup**: dispose routes through Cordis effects and roll back only this activation on registration failure.
- **Reuse the host**: uses `ctx.webServer`, with no additional port or fallback slot.
- **Client API**: statically generate request functions and types through [GenAPI](https://github.com/hairyf/genapi/blob/main/README_CN.md), without executing host code.
- **Separation of concerns**: split the service layer from the implementation with the simple `defineService` helper.

## 🚀 Quick start

### 1. Define and activate a route service

Business handlers are ordinary functions returning JSON objects:

```ts
// src/host/server/routes/health.ts
export function health() {
  return { status: 'ok' }
}
```

```ts
// src/host/server/index.ts
import { defineWebServer } from 'dsh-elysia'
import { t } from 'elysia'
import { health } from './routes/health'

export const server = defineWebServer((app) => {
  app.get('/api/health', health)
  app.get('/api/users/:id', context => ({ id: context.params.id }))
  app.post('/api/echo', context => ({ message: context.body.message }), {
    body: t.Object({ message: t.String() }),
  })
})
```

```ts
// src/host/apply.ts
import type { Context } from '@deepseek-ai/cordis'
import { server } from './server'

export const inject = ['webServer']

export function apply(ctx: Context): void {
  ctx.effect(() => server(ctx), 'elysia:routes')
}
```

> `server(ctx)` returns an idempotent disposer that cleans up automatically when the plugin unloads; if registration fails, only the routes from this activation are rolled back.

---

### 2. Read the context and options

Pass configuration or runtime dependencies through `server(ctx, options)` and read it in handlers:

```ts
// src/host/server/index.ts
import { defineWebServer } from 'dsh-elysia'
import { getServerContext, getServerOptions } from 'dsh-elysia/utils'

export interface Options {
  startedAt: number
}

export const server = defineWebServer<Options>((app) => {
  app.get('/api/status', (context) => {
    const ctx = getServerContext(context)
    const options = getServerOptions<Options>(context)
    return { port: ctx.webServer.port, uptimeMs: Date.now() - options.startedAt }
  })
})
```

> Each activation captures its own Context and options; the native Elysia context carries the activation's `__host_instance`, so pass it directly to the helpers. While active, `getServerContext(server)` / `getServerOptions(server)` also work outside handlers.

---

### 3. Native request validation

```ts
import { defineWebServer } from 'dsh-elysia'
import { t } from 'elysia'

export const server = defineWebServer((app) => {
  app.post('/api/messages', context => ({
    message: context.body.message,
    limit: context.query.limit ?? 10,
  }), {
    query: t.Object({ limit: t.Optional(t.Number()) }),
    body: t.Object({ message: t.String() }),
  })
})
```

Read `context.query`, `context.body`, `context.params`, `context.request.method`, and `context.path`. Use Elysia route schemas for validation and inference; type assertions are not runtime validation.

---

## 🧩 Separation of concerns

Borrowing NestJS's layered architecture, we recommend that routes read params and return results, while services handle the business logic.

A simple example: the plugin panel shows the list of child sessions, and the Agent tool shares the same `session.list(parentId)`; the filtering logic lives in the service only once:

```ts
// src/host/apply.ts
export const inject = ['webServer', 'sessions']
```

```ts
// src/host/service/session.ts
import { defineService, getServerContext } from 'dsh-elysia/utils'
import { server } from '../server'

export const session = defineService({
  list(parentId: string) {
    const ctx = getServerContext(server)
    return ctx.sessions.list()
      .filter(item => item.header.parentSession === parentId)
      .map(({ id, header }) => ({ id, createdAt: header.createdAt }))
  },
})
```

```ts
// src/host/server/routes/session.ts (plugin panel route)
import type { Context } from 'elysia'
import { session } from '../../service/session'

// GET /api/sessions/:parentId/children
export function listChildren(context: Context) {
  return session.list(context.params.parentId)
}
```

```ts
// src/host/tools/count-children.ts (Agent tool)
import { session } from '../service/session'

export function countChildren(sessionId: string) {
  const count = session.list(sessionId).length
  return `This session has ${count} loaded child sessions`
}
```

## 🛠️ Generate the client API

`dsh-elysia/genapi` provides the `original` stage of [GenAPI](https://github.com/hairyf/genapi/blob/main/README_CN.md): it statically analyses routes, handlers, and query/body schemas to generate client code and types directly, without executing host code or starting a server.

```sh
pnpm add -D @genapi/core @genapi/pipeline @genapi/presets
```
```ts
// genapi.config.ts
import { defineConfig } from '@genapi/core'
import pipeline from '@genapi/pipeline'
import { fetch } from '@genapi/presets'
import { original } from 'dsh-elysia/genapi'

export default defineConfig({
  preset: pipeline(
    fetch.ts.config,
    original,
    fetch.ts.parser,
    fetch.ts.compiler,
    fetch.ts.generate,
    fetch.ts.dest
  ),
  input: './src/host/server/index.ts',
  output: {
    main: 'src/client/apis/index.ts',
    type: 'src/client/apis/index.type.ts',
  },
})
```

Declare query/body contracts with native `t.Object` schemas and return plain JSON objects. Run code generation:

```sh
pnpm exec genapi
```

---

## 💡 Example project

See the [playground](playground) example (including the [GenAPI config](playground/genapi.config.ts) and the [generated output](playground/src/client/apis/index.ts)):

```sh
# From the repository root
pnpm install
pnpm build
pnpm --dir playground genapi
pnpm --dir playground typecheck
pnpm --dir playground build
```

The example loads into a real host through its Cordis loader patch. If the host is already running, do not start another server; apply the [patch](playground/cordis.patch.yml) through the existing host's plugin-loading procedure. For an initial launch, run `pnpm dev:dsh` from playground (requires the dsh CLI).

---

## 📚 API reference

<details>
<summary>View the full API documentation</summary>

### `dsh-elysia`

<!-- automd:jsdocs src="./src/index.ts" headingLevel=3 -->

#### `defineWebServer(setup)`

Register native Elysia routes on the existing host, without listening.

<!-- /automd -->

### `dsh-elysia/utils`

<!-- automd:jsdocs src="./src/utils.ts" headingLevel=3 -->

#### `defineService(service)`

Require every service member to be a function in TypeScript and return the object unchanged at runtime.

#### `getServerContext(source)`

Get the Cordis context from an active server or a decorated Elysia context.

#### `getServerOptions(source)`

Get the options passed to the server at activation.

<!-- /automd -->

### `dsh-elysia/genapi`

<!-- automd:jsdocs src="./src/genapi.ts" headingLevel=3 -->

#### `original(configRead)`

Extract routes and request and response types for GenAPI without executing the local server entry.

<!-- /automd -->

</details>

---

## 🛠️ Development and contributing

```sh
pnpm install     # install dependencies
pnpm lint        # code style check
pnpm knip        # unused code/dependency check
pnpm test        # run unit and integration tests
pnpm typecheck   # TypeScript type check
pnpm build       # build the project
pnpm coverage    # run tests, emit coverage reports and enforce the 90% thresholds
```

---

## 📜️ License

MIT; the original [license](<LICENSE.md>) is retained.

<!-- Badges -->

[npm-version-src]: https://img.shields.io/npm/v/dsh-elysia?style=flat&colorA=080f12&colorB=1fa669
[npm-version-href]: https://npmjs.com/package/dsh-elysia
[npm-downloads-src]: https://img.shields.io/npm/dm/dsh-elysia?style=flat&colorA=080f12&colorB=1fa669
[npm-downloads-href]: https://npmjs.com/package/dsh-elysia
[bundle-src]: https://img.shields.io/bundlephobia/minzip/dsh-elysia?style=flat&colorA=080f12&colorB=1fa669&label=minzip
[bundle-href]: https://bundlephobia.com/result?p=dsh-elysia
[license-src]: https://img.shields.io/github/license/omdsh-dev/dsh-elysia.svg?style=flat&colorA=080f12&colorB=1fa669
[license-href]: https://github.com/omdsh-dev/dsh-elysia/blob/main/LICENSE.md
[jsdocs-src]: https://img.shields.io/badge/jsdocs-reference-080f12?style=flat&colorA=080f12&colorB=1fa669
[jsdocs-href]: https://www.jsdocs.io/package/dsh-elysia
[coverage-src]: https://codecov.io/gh/omdsh-dev/dsh-elysia/graph/badge.svg
[coverage-href]: https://codecov.io/gh/omdsh-dev/dsh-elysia
