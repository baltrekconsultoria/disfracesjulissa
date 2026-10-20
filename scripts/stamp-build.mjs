#!/usr/bin/env node
// Sella el commit Git y la hora en el bundle de Edge Functions antes de desplegar.
// Uso: node scripts/stamp-build.mjs   (y registrar el commit en docs/despliegues.md)
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const file = 'supabase/functions/_shared/build-info.ts';
let commit = 'unknown';
try { commit = execSync('git rev-parse --short=12 HEAD').toString().trim(); } catch { /* sin git */ }
const builtAt = new Date().toISOString();
const src = readFileSync(file, 'utf8')
  .replace(/commit: '[^']*'/, `commit: '${commit}'`)
  .replace(/built_at: '[^']*'/, `built_at: '${builtAt}'`);
writeFileSync(file, src);
console.log(JSON.stringify({ commit, built_at: builtAt }));
