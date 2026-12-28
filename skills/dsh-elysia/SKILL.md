---
name: dsh-elysia
description: Build or review DeepSeek Harness plugin routes with Elysia and Cordis. Use for defineWebServer, getServerContext, getServerOptions, sharing domain logic with defineService, or generating typed clients with dsh-elysia/genapi.
license: MIT
compatibility: Requires Node.js, pnpm, Elysia 1.4.30, @elysiajs/node 1.4.5 and a DSH 0.4.x host (>=0.4.0-rc.1 <0.5.0) with Cordis 4.3 providing webServer. Bun is not required.
metadata:
  author: omdsh-dev
  version: "0.0.0"
---

# dsh-elysia

Use the host's `ctx.webServer`, not a standalone Elysia server. The Node adapter is internal; do not call `listen` or bind another port. Read only the references relevant to the task.

| Task | Reference |
| --- | --- |
| Register native Elysia routes, read context or options, or debug activation and cleanup | [Routing and lifecycle](references/api.md) |
| Share business logic between routes and Agent tools, access host services, or organize `defineService` methods | [Domain services](references/service.md) |
| Generate a typed client or troubleshoot schemas, paths, and JSON contracts | [GenAPI](references/genapi.md) |

Run the project's type checks and relevant tests. If a client contract changes, regenerate the client and review the diff.
