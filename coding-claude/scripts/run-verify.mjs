#!/usr/bin/env node
// Verifier helper: run project commands on the merged task branch, then diff against the
// recorded base and flag changes to protected paths, check config and .studio/**.
//   node run-verify.mjs --base <sha> [--scope work/<task-id>/scope.json] [--out <file.json>] [--cwd <dir>]
// With .studio/modules.json: changes in locked modules or outside --scope FAIL; new cross-module
// imports that break the registry are flagged (dependency_check warn) or FAIL (block).
// Exit 0 PASS / PASS-FLAGGED, 1 FAIL / INVALID, 2 CONFIG-ERROR.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { checkConfigKind, findProject, isStudioPath, matchPath } from './lib/config.mjs';
import { MODULES_REL, dependencyProblems, findTaskScopeFile, loadModules, loadScope, scopeProblem } from './lib/modules.mjs';
import { checkRules } from '../skills/coding-claude/templates/gate/gate.mjs';
import { ConfigError, markdownOut, resolveReportOut, toMarkdown } from './lib/verify-report.mjs';
import { git, redCheck, resolveRedCommits, runCommands } from './lib/verify-run.mjs';

const GUARDED_KEYS = ['commands', 'protected_paths', 'gated_commands', 'rules', 'fail_output', 'setup', 'autonomy'];
const PACKAGE_KEYS = ['scripts', 'jest', 'vitest', 'mocha', 'ava', 'c8', 'nyc'];
const SKIP_RE = /\.skip\(|\.only\(|\bxit\(|\bxdescribe\(|\bxtest\(|@pytest\.mark\.skip|\bpytest\.skip\(|@unittest\.skip|\bt\.Skip\(|@Disabled|\bit\.todo|\{\s*skip:\s*true\s*\}/g;
const ASSERT_RE = /\bassert|\bexpect\(/g;
const SNAPSHOT_RE = /(^|\/)__snapshots__\/|\.snap$|golden|(^|\/)snapshots?\//i;
const IGNORED_PATHS = [':(exclude)work', ':(exclude,literal)PLAN.md', ':(exclude,glob)plans/*.md'];


let reportOut;
let reportRoot;

function parseArgs(argv) {
  const a = { expectRed: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--base') a.base = argv[++i];
    else if (argv[i] === '--expect-red') a.expectRed.push(argv[++i]);
    else if (argv[i] === '--out') a.out = argv[++i];
    else if (argv[i] === '--cwd') a.cwd = argv[++i];
    else if (argv[i] === '--scope') a.scope = argv[++i];
  }
  return a;
}

function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/** HEAD + hash of tracked changes, ignoring work/ and root PLAN.md. */
function snapshot(root) {
  const diff = git(['diff', 'HEAD', '--binary', '--no-ext-diff', '--', '.', ...IGNORED_PATHS], root, true) ?? '';
  return {
    head: git(['rev-parse', 'HEAD'], root).trim(),
    trackedHash: crypto.createHash('sha256').update(diff).digest('hex'),
    indexFlags: new Map(git(['ls-files', '-v', '-z', '--', '.', ...IGNORED_PATHS], root).split('\0').filter(Boolean).map((line) => [line.slice(2), line[0]])),
  };
}

function invalidIndexFiles(before, after) {
  return [...new Set([...before.keys(), ...after.keys()])].filter((file) => {
    const a = before.get(file);
    const b = after.get(file);
    return [a, b].some((tag) => tag && (tag === 'S' || /^[a-z]$/.test(tag))) || a !== b;
  }).sort();
}

function packageScriptFiles(root) {
  let pkg;
  try { pkg = JSON.parse(git(['show', 'HEAD:./package.json'], root, true)); } catch { return new Set(); }
  const files = new Set();
  for (const body of Object.values(pkg?.scripts ?? {})) {
    if (typeof body !== 'string') continue;
    for (const raw of body.match(/"[^"]*"|'[^']*'|[^\s;&|]+/g) || []) {
      const token = raw.replace(/^["']|["']$/g, '');
      if (token.startsWith('-') || /^[a-z]+:\/\//i.test(token)) continue;
      if (!/[\\/]/.test(token) && !/\.(?:[cm]?js|ts|py|sh|ps1)$/i.test(token)) continue;
      const rel = path.relative(root, path.resolve(root, token.replace(/\\/g, '/'))).replace(/\\/g, '/');
      files.add(rel.toLowerCase());
    }
  }
  return files;
}

/** Committed, uncommitted tracked and untracked changes, excluding work/ and root PLAN.md. */
function collectChanges(root, mergeBase) {
  const changes = new Map();
  const add = (out, source) => {
    for (const line of (out || '').split('\n')) {
      const [st, ...rest] = line.split('\t');
      if (st && rest.length) changes.set(rest.join('\t'), { status: st[0], source });
    }
  };
  add(git(['diff', '--no-renames', '--relative', '--name-status', `${mergeBase}...HEAD`, '--', '.', ...IGNORED_PATHS], root), 'committed');
  add(git(['diff', '--no-renames', '--relative', '--name-status', 'HEAD', '--', '.', ...IGNORED_PATHS], root, true), 'uncommitted');
  for (const f of git(['ls-files', '--others', '--exclude-standard', '--', '.', ...IGNORED_PATHS], root).split('\n').filter(Boolean)) {
    changes.set(f, { status: 'A', source: 'untracked' });
  }
  return changes;
}

const count = (text, re) => (text.match(re) || []).length;

function analyze(root, rel, change, mergeBase) {
  const reasons = [];
  if (change.status === 'D') reasons.push('file deleted');
  if (SNAPSHOT_RE.test(rel) && change.status !== 'A') reasons.push('snapshot/golden file changed');
  if (change.status === 'M') {
    const before = git(['show', `${mergeBase}:./${rel}`], root, true) ?? '';
    const after = fs.readFileSync(path.join(root, rel), 'utf8');
    const skips = count(after, SKIP_RE) - count(before, SKIP_RE);
    if (skips > 0) reasons.push(`added ${skips} skip marker(s) (skip/only/todo/disabled)`);
    const a0 = count(before, ASSERT_RE);
    const a1 = count(after, ASSERT_RE);
    if (a1 < a0) reasons.push(`assertion-like lines ${a0} -> ${a1}`);
  }
  if (change.status === 'A' && !reasons.length) reasons.push('new file in protected path');
  if (change.status === 'M' && !reasons.length) reasons.push('modified (no loosening heuristic hit)');
  return reasons;
}

/** Manifest (package.json, pyproject.toml, setup.cfg): reasons, or null when nothing check-relevant changed. */
function analyzeManifest(root, rel, change, base) {
  if (!/(^|\/)package\.json$/i.test(rel)) return [`manifest changed (${change.status}): test config may live here`];
  if (change.status !== 'M') return [`package.json ${change.status === 'A' ? 'added' : 'deleted'}`];
  try {
    const before = JSON.parse(git(['show', `${base}:./${rel}`], root));
    const head = JSON.parse(git(['show', `HEAD:./${rel}`], root));
    const working = JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
    const changed = PACKAGE_KEYS.filter((key) => [head, working].some((pkg) =>
      Object.hasOwn(before, key) !== Object.hasOwn(pkg, key) || stable(before[key]) !== stable(pkg[key])));
    return changed.length ? changed.map((key) => `package.json ${key} changed`) : null;
  } catch {
    return ['package.json changed (could not parse base/HEAD/working tree to compare scripts/test config)'];
  }
}

function writeReport(out, report, md) {
  resolveReportOut(reportRoot, out);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  resolveReportOut(reportRoot, out);
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  fs.writeFileSync(markdownOut(out), md);
}

function guardedConfigDiff(root, mergeBase, config) {
  const baseRaw = git(['show', `${mergeBase}:./.studio/project.json`], root, true);
  if (baseRaw === null) return ['.studio/project.json does not exist at the merge-base'];
  let baseCfg;
  try { baseCfg = JSON.parse(baseRaw); } catch { return ['.studio/project.json at the merge-base is unparseable']; }
  const changed = GUARDED_KEYS.filter((k) => stable(baseCfg?.[k]) !== stable(config[k]));
  const parse = (raw) => { try { return stable(JSON.parse(raw)); } catch { return `unparseable:${raw}`; } };
  const baseMods = git(['show', `${mergeBase}:./${MODULES_REL}`], root, true);
  const file = path.join(root, MODULES_REL);
  const nowMods = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if ((baseMods === null) !== (nowMods === null) || (nowMods !== null && parse(baseMods) !== parse(nowMods))) changed.push(MODULES_REL);
  return changed;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const project = findProject(args.cwd || process.cwd());
  if (!project) throw new ConfigError('.studio/project.json not found');
  if (args.out) {
    reportRoot = project.root;
    reportOut = resolveReportOut(reportRoot, args.out);
  }
  if (project.broken) throw new ConfigError(`.studio/project.json is unparseable: ${project.error}`);
  const { root, config } = project;

  if (!args.base) throw new ConfigError('--base <sha> is required (the base SHA Lead recorded in the handoff)');
  const base = git(['rev-parse', '--verify', `${args.base}^{commit}`], root, true)?.trim();
  if (!base) throw new ConfigError(`base ref not found: ${args.base}`);
  const head = git(['rev-parse', 'HEAD'], root).trim();
  if (base === head) throw new ConfigError(`base equals HEAD (${head.slice(0, 12)}): nothing to verify. Verify the merged task branch with the base recorded BEFORE the task started`);
  const mergeBase = git(['merge-base', base, 'HEAD'], root, true)?.trim();
  if (!mergeBase) throw new ConfigError('no merge-base between base and HEAD');
  if (mergeBase === head) throw new ConfigError('HEAD is an ancestor of base: wrong branch checked out or wrong base');

  const changedKeys = guardedConfigDiff(root, mergeBase, config);
  if (changedKeys.length) {
    throw new ConfigError(`config changed, needs owner approval; nothing was executed (${changedKeys.join(', ')} differ from the merge-base ${mergeBase.slice(0, 12)})`);
  }
  const reg = loadModules(root);
  if (args.scope && !reg) throw new ConfigError(`--scope given but ${MODULES_REL} does not exist`);
  const scope = args.scope ? loadScope(path.resolve(root, args.scope), reg) : null;
  const redCommits = resolveRedCommits(root, args.expectRed, config);
  const redChecks = [];
  for (const sha of redCommits) redChecks.push(await redCheck(root, config, sha));
  const untrackedBefore = new Set(git(['ls-files', '--others', '--exclude-standard', '--', '.', ...IGNORED_PATHS], root).split('\n').filter(Boolean));

  const before = snapshot(root);
  const scriptFiles = packageScriptFiles(root);
  const commands = await runCommands(root, config);
  const after = snapshot(root);
  let invalidReason = null;
  if (after.head !== before.head) invalidReason = `HEAD changed during the run (${before.head.slice(0, 12)} -> ${after.head.slice(0, 12)})`;
  else if (after.trackedHash !== before.trackedHash) invalidReason = 'tracked files were modified by the commands';
  const indexFiles = invalidIndexFiles(before.indexFlags, after.indexFlags);
  if (indexFiles.length) {
    invalidReason = [invalidReason, `index flags (skip-worktree, assume-unchanged, or changed during the run): ${indexFiles.join(', ')}`].filter(Boolean).join('; ');
  }

  const changes = collectChanges(root, mergeBase);
  const flagged = [];
  for (const [rel, change] of [...changes].sort()) {
    if (rel.toLowerCase() === 'lessons.md') {
      flagged.push({ path: rel, status: change.status, source: change.source, scope: 'lessons', reasons: ['LESSONS.md changed: the reviewer checks every changed line (step 4b)'] });
      continue;
    }
    const studio = isStudioPath(rel);
    const pattern = studio ? '.studio/**' : matchPath(rel, config.protected_paths);
    const cfg = scriptFiles.has(rel.toLowerCase()) ? { hard: true, kind: 'file run by a package script' } : checkConfigKind(rel, config);
    if (!pattern && !cfg) continue;
    let reasons = studio || pattern ? analyze(root, rel, change, mergeBase) : [];
    if (studio) reasons.unshift(`.studio change (${change.status})`);
    else if (cfg) {
      const extra = cfg.hard ? [`check-config file changed (${cfg.kind}, ${change.status})`] : analyzeManifest(root, rel, change, base);
      if (extra === null && !pattern) continue;
      reasons = [...(extra ?? []), ...reasons];
    }
    flagged.push({ path: rel, status: change.status, source: change.source, scope: studio ? '.studio' : pattern ?? `check-config: ${cfg.kind}`, reasons });
  }

  let modules = null;
  if (reg) {
    const scopeViolations = [];
    const dependencyViolations = [];
    for (const [rel, change] of [...changes].sort()) {
      if (isStudioPath(rel)) continue; // flagged above; modules.json itself is guarded
      if (rel.toLowerCase() === 'lessons.md') continue;
      if (change.source === 'untracked' && !untrackedBefore.has(rel)) continue; // output of the project commands
      const reason = scopeProblem(rel, reg, scope);
      if (reason) scopeViolations.push({ path: rel, status: change.status, reason });
      if (reg.dependency_check === 'off' || change.status === 'D') continue;
      let text;
      try { text = fs.readFileSync(path.join(root, rel), 'utf8'); } catch { continue; }
      // only violations this task added: drop those already present in the file at the merge-base
      const old = change.status === 'A' ? null : git(['show', `${mergeBase}:./${rel}`], root, true);
      const key = (p) => `${p.to}|${p.target}|${p.reason}`;
      const known = new Set(old === null ? [] : dependencyProblems(root, rel, old, reg).map(key));
      for (const p of dependencyProblems(root, rel, text, reg)) if (!known.has(key(p))) dependencyViolations.push({ file: rel, ...p });
    }
    const defaultScope = scope ? null : findTaskScopeFile(root)?.file ?? null;
    modules = { scope, missingScope: defaultScope, dependencyCheck: reg.dependency_check, scopeViolations, dependencyViolations };
  }
  const moduleFail = !!modules && (modules.scopeViolations.length > 0 || (modules.dependencyCheck === 'block' && modules.dependencyViolations.length > 0));
  const moduleFlag = !!modules && ((modules.dependencyCheck === 'warn' && modules.dependencyViolations.length > 0) || !!modules.missingScope);

  const { violations: ruleViolations, skipped: rulesSkipped } = checkRules(root, config, base);
  const allOk = commands.every((c) => c.ok);
  const redFail = redChecks.some((c) => !c.ok);
  const result = invalidReason ? 'INVALID' : !allOk || moduleFail || ruleViolations.length || redFail ? 'FAIL' : flagged.length || moduleFlag || rulesSkipped.length ? 'PASS-FLAGGED' : 'PASS';
  const report = {
    result, invalidReason, head: after.head,
    dirty: git(['status', '--porcelain', '--', '.', ...IGNORED_PATHS], root).trim().length > 0,
    base, mergeBase, commands,
    changedFiles: [...changes].map(([p, c]) => ({ path: p, ...c })),
    flagged, modules, ruleViolations, rulesSkipped, redChecks, generatedAt: new Date().toISOString(),
  };
  const md = toMarkdown(report);
  if (reportOut) writeReport(reportOut, report, md);
  process.stdout.write(md);
  return result === 'PASS' || result === 'PASS-FLAGGED' ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (e) {
  const msg = `CONFIG-ERROR: config error: ${e.message}`;
  console.error(msg);
  try {
    if (reportOut) writeReport(reportOut, { result: 'CONFIG-ERROR', error: e.message, generatedAt: new Date().toISOString() }, `# Verify: CONFIG-ERROR\n\n${e.message}\n`);
  } catch { /* report is best effort */ }
  process.exitCode = 2;
}
