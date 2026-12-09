#!/usr/bin/env node
// SAST triage: semgrep JSON -> suppressed, deduped, reviewable findings.
// Usage: node triage.mjs semgrep.json suppressions.json > review.tsv
import fs from "node:fs";

const TEST_PATH = /(^|[\\/])(test|tests|__tests__|spec|fixtures?|mocks?)([\\/]|$)/i;
const SAFE_ARG = /^\s*(["'`][^"'`]*["'`]|\d+)\s*$/;

export function triage(results, suppressions = []) {
  const sup = new Set(suppressions.map((s) => s.rule));
  const stats = { raw: 0, test: 0, suppressed: 0, constant: 0, dedup: 0, kept: 0 };
  const byKey = new Map();
  for (const r of results) {
    stats.raw++;
    const rule = r.check_id || r.rule || "?";
    const path = r.path || "";
    if (TEST_PATH.test(path)) { stats.test++; continue; }
    if (sup.has(rule)) { stats.suppressed++; continue; }
    const line = r.start?.line ?? 0;
    const code = (r.extra?.lines || "").trim();
    // constant-argument sink: `exec("ls")` style, no concatenation/variable
    if (SAFE_ARG.test(code.replace(/^.*\(([^)]*)\).*$/, "$1"))) { stats.constant++; continue; }
    const key = `${rule}::${code.replace(/\s+/g, " ").slice(0, 120)}`;
    if (!byKey.has(key)) byKey.set(key, { rule, paths: [], line, code });
    const f = byKey.get(key);
    if (!f.paths.includes(`${path}:${line}`)) f.paths.push(`${path}:${line}`);
  }
  for (const f of byKey.values()) { if (f.paths.length > 1) stats.dedup += f.paths.length - 1; }
  stats.kept = byKey.size;
  return { stats, findings: [...byKey.values()].sort((a, b) => b.paths.length - a.paths.length) };
}

if (process.argv[1] && process.argv[1].endsWith("triage.mjs")) {
  const [, , input, supp] = process.argv;
  if (!input) { console.error("usage: triage.mjs semgrep.json [suppressions.json]"); process.exit(2); }
  const j = JSON.parse(fs.readFileSync(input, "utf8"));
  const s = supp ? JSON.parse(fs.readFileSync(supp, "utf8")) : [];
  const { stats, findings } = triage(j.results || [], s);
  console.error(JSON.stringify(stats));
  console.log("rule\tcount\tlocations\tsample");
  for (const f of findings) console.log(`${f.rule}\t${f.paths.length}\t${f.paths.slice(0, 3).join(",")}\t${f.code.slice(0, 100)}`);
}
