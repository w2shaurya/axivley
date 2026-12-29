/** Loads Axivley's TypeScript benchmark helpers in Node for the standalone labeling server. */

import { registerHooks } from "node:module";

const source = new URL("../src/", import.meta.url);

// Resolve the checkout's extensionless imports without loading Vite or changing the app.
/**
 * Resolve checkout aliases and extensionless TypeScript imports during the callback. Remove the
 * hooks on exit.
 */
export async function withNativeBenchmarkModules(run) {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (!context.parentURL?.startsWith(source.href) || !/^(\.\.?\/|@\/)/u.test(specifier)) {
        return next(specifier, context);
      }
      const url = specifier.startsWith("@/") ? new URL(specifier.slice(2), source) : new URL(specifier, context.parentURL);
      if (!url.href.startsWith(source.href)) throw new Error("Unexpected benchmark module path.");
      return next(url.href.endsWith(".ts") ? url.href : `${url.href}.ts`, context);
    },
    load(url, context, next) {
      return next(url, url.startsWith(source.href) && url.endsWith(".ts")
        ? { ...context, format: "module-typescript" }
        : context);
    },
  });
  try {
    return await run(name => import(new URL(`benchmark/${name}.ts`, new URL("lib/", source)).href));
  } finally {
    hooks.deregister();
  }
}
