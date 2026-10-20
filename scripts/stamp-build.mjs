#!/usr/bin/env node
// Sella en el repositorio el release (commit Git de origen + hora UTC). El bundle lo lleva estático,
// así que el autodespliegue no necesita ejecutar este script. Uso: node scripts/stamp-build.mjs
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const file = 'supabase/functions/_shared/build-info.ts';
const commit = execSync('git rev-parse --short=12 HEAD').toString().trim();
const builtAt = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const release = `rc-2e-${commit}-${builtAt.replace(/[-:]/g, '')}`;
const src = readFileSync(file, 'utf8')
  .replace(/release: '[^']*'/, `release: '${release}'`)
  .replace(/commit: '[^']*'/, `commit: '${commit}'`)
  .replace(/built_at: '[^']*'/, `built_at: '${builtAt}'`);
writeFileSync(file, src);
console.log(JSON.stringify({ release, commit, built_at: builtAt }));
