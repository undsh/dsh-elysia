import type { Context as CordisContext } from '@deepseek-ai/cordis'
import type { HostContext, HostService, HostServiceInstance } from './index'

type ServiceMethod = (...args: any[]) => any

/** Get the Cordis context from an active server or a decorated Elysia context. */
export function getServerContext<Context = CordisContext>(source: HostService<any> | HostContext<unknown>): Context {
  return instanceOf(source).context as Context
}

/** Get the options passed to the server at activation. */
export function getServerOptions<Options>(source: HostService<Options> | HostContext<Options>): Options {
  return instanceOf(source).options
}

function instanceOf<Options>(source: HostService<Options> | HostContext<Options>): HostServiceInstance<Options> {
  const instance = source?.__host_instance
  if (!instance)
    throw new TypeError('dsh-elysia: service is not active or context does not belong to a host service')
  return instance
}

/** Require every service member to be a function in TypeScript and return the object unchanged at runtime. */
export function defineService<T extends Record<string, ServiceMethod>>(service: T): T {
  return service
}
