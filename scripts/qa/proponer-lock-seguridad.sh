#!/usr/bin/env bash
# Controlled candidate generation only: the checked-out lock is never changed.
set -euo pipefail
export NPM_CONFIG_USERCONFIG=/dev/null
root="$PWD"
tmp="$RUNNER_TEMP/security-lock-candidate"
mkdir -p "$tmp"
cp package.json package-lock.json "$tmp/"
cp qa-npm-audit.json "$tmp/audit-before.json"
cd "$tmp"
node -e 'const a=require("./audit-before.json"); if(!a.vulnerabilities) process.exit(1); console.log(Object.keys(a.vulnerabilities).join("\n"))' > packages.txt
mapfile -t packages < packages.txt
npm update --package-lock-only --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/ "${packages[@]}"
npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org/
npm audit --json --registry=https://registry.npmjs.org/ > audit-after.json || true
npm audit --omit=dev --json --registry=https://registry.npmjs.org/ > audit-after-production.json || true
node -e 'for(const f of ["audit-after.json","audit-after-production.json"]){const a=require("./"+f);if(!a.metadata?.vulnerabilities)process.exit(1);console.log(f,JSON.stringify(a.metadata.vulnerabilities),JSON.stringify(a.vulnerabilities))}'
for name in "${packages[@]}"; do
  printf '\n### %s\n' "$name" >> "$root/qa-npm-explain.txt"
  npm explain "$name" >> "$root/qa-npm-explain.txt" 2>&1 || true
  npm ls "$name" --all >> "$root/qa-npm-explain.txt" 2>&1 || true
done
cp audit-after.json audit-after-production.json "$root/"
node -e 'const fs=require("fs"),z=require("zlib");const x=z.gzipSync(fs.readFileSync("package-lock.json")).toString("base64");for(let i=0;i<x.length;i+=12000)console.log("LOCK_SECURITY_PART_"+String(i/12000).padStart(3,"0")+"="+x.slice(i,i+12000));console.log("LOCK_SECURITY_END="+Math.ceil(x.length/12000));'

