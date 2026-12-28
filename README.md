# dsh-elysia

[![npm version][npm-version-src]][npm-version-href]
[![npm downloads][npm-downloads-src]][npm-downloads-href]
[![bundle][bundle-src]][bundle-href]
[![JSDocs][jsdocs-src]][jsdocs-href]
[![coverage][coverage-src]][coverage-href]
[![License][license-src]][license-href]

✨ **dsh-elysia** 为 DeepSeek Harness 插件 host 集成 [Elysia](<https://elysiajs.com/>)——注重开发体验与类型安全的 Web 框架，以 schema 驱动请求验证和类型推导，通过 Cordis 管理注册与卸载。使用现有 Node.js 宿主，不需要 Bun，不启动额外服务器。

[English](<README.en.md>)

## 📦 安装

```sh
pnpm add dsh-elysia elysia@1.4.30
```

> 需要 DSH 0.4.x（`>=0.4.0-rc.1 <0.5.0`）与 Cordis 4.3。使用 Elysia **1.4.30** 与 `@elysiajs/node` **1.4.5**；宿主须在插件激活前提供 `webServer`，插件不要调用 `listen`。

<details>
<summary>Are you an AI?</summary>

可运行 <code>npx skills add omdsh-dev/dsh-elysia --skill dsh-elysia -y</code> 安装技能。请先询问使用者需要支持哪些 Agent，通过 <code>--agent</code> 避免安装不需要的代理目录。

</details>

## 特性

- **原生 Elysia**：原生 context、路由处理器、参数、生命周期 hooks、`t.Object` 验证与链式注册。
- **宿主路由**：从字符串路径推导 exact/prefix 匹配，由 Elysia 完成实际路由与验证。
- **上下文与选项**：在处理器中或服务外读取本次激活的 Cordis Context 和配置。
- **生命周期清理**：通过 Cordis effect 卸载路由，注册失败时仅回滚本次激活。
- **复用宿主服务**：使用 `ctx.webServer`，不占用额外端口或 fallback。
- **客户端 API**：通过 [GenAPI](https://github.com/hairyf/genapi/blob/main/README_CN.md) 静态生成请求函数和类型，不执行宿主代码。
- **关注点分离**：通过简易的 `defineService` 函数分离服务层与实现。

## 🚀 快速开始

### 1. 定义与激活路由服务

业务处理器是普通函数，返回 JSON 对象：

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

> `server(ctx)` 返回幂等的卸载函数，插件卸载时自动清理；若注册失败，仅回滚本次激活的路由。

---

### 2. 读取上下文与配置选项

通过 `server(ctx, options)` 注入配置或运行时依赖，并在处理器中读取：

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

> 每次激活独立捕获 Context 与选项；原生 Elysia context 自带本次激活的 `__host_instance`，直接传给 helper 即可。激活期间也可用 `getServerContext(server)` / `getServerOptions(server)` 在处理器外读取。

---

### 3. 原生请求验证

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

读取 `context.query`、`context.body`、`context.params`、`context.request.method` 和 `context.path`。让 Elysia route schema 负责验证与类型推导，不用类型断言代替运行时验证。

---

## 🧩 关注点分离

借鉴 NestJS 的分层架构，我们推荐路由负责读参数、返回结果，服务负责处理业务逻辑：

一个简单的例子，插件面板要展示子会话列表，Agent 工具两者共用 `session.list(parentId)`，只在服务里写一次筛选逻辑：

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
  return `当前会话有 ${count} 个已加载的子会话`
}
```

## 🛠️ 生成客户端 API

`dsh-elysia/genapi` 提供 [GenAPI](https://github.com/hairyf/genapi/blob/main/README_CN.md) 的 `original` 阶段，通过静态分析路由、处理器与 query/body schema 直接生成客户端代码与类型，无需执行宿主代码或启动服务器。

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

用原生 `t.Object` schema 声明 query/body 契约，并返回普通 JSON 对象。执行生成：

```sh
pnpm exec genapi
```

---

## 💡 示例项目

查看 [playground](playground) 示例（含 [GenAPI 配置](playground/genapi.config.ts) 与[生成产物](playground/src/client/apis/index.ts)）：

```sh
# 仓库根目录
pnpm install
pnpm build
pnpm --dir playground genapi
pnpm --dir playground typecheck
pnpm --dir playground build
```

示例通过 Cordis loader patch 加载到真实宿主。若宿主已在运行，不要另起服务器；按现有宿主的插件加载流程应用 [patch](playground/cordis.patch.yml)。首次启动可在 playground 目录使用 `pnpm dev:dsh`（需要已安装 dsh CLI）。

---

## 📚 API 参考

<details>
<summary>查看完整 API 文档</summary>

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

## 🛠️ 开发与贡献

```sh
pnpm install     # 安装依赖
pnpm lint        # 代码风格检查
pnpm knip        # 冗余代码/依赖检查
pnpm test        # 执行单元与集成测试
pnpm typecheck   # TypeScript 类型检查
pnpm build       # 项目构建
pnpm coverage    # 执行测试、生成覆盖率报告并校验 90% 阈值
```

---

## 📜️ 许可证

MIT，保留原 [许可证](<LICENSE.md>)。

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
