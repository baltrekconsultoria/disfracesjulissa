import { logBoot } from '../_shared/build-info.ts';
import { createAuthProbeHandler } from './probe.ts';

declare const EdgeRuntime: { waitUntil(task: Promise<void>): void } | undefined;

const name = 'kommo-cumpleanos-qa-auth-probe';
const runtime = typeof EdgeRuntime === 'undefined' ? undefined : EdgeRuntime;
logBoot(name);
Deno.serve(createAuthProbeHandler({
  getEnv: (key) => Deno.env.get(key),
  fetch,
  waitUntil: typeof runtime?.waitUntil === 'function' ? (task) => runtime.waitUntil(task) : undefined,
  report: (event) => console.info(JSON.stringify({ fn: name, ...event })),
}));
