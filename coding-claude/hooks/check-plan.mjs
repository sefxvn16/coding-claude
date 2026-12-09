// Stop (main session): two checks on a coding-claude project.
// 1. Block: a done PLAN item (`[x]`) checked by the verifier (`Kiểm bởi: verifier`) must cite a run-verify
//    report (`work/<task-id>/05-verify-<n>.json` or `.md`) that exists, says PASS or PASS-FLAGGED, and whose
//    HEAD is in the history of the current HEAD. Plan files: root PLAN.md and plans/*.md.
// 2. Warn: builder worktrees under .claude/worktrees/ and builder branches (cs/<task-id>-<n>, worktree-agent-*)
//    already merged into HEAD but not cleaned up (build.md, Cleanup).
// Releases the stop on the second consecutive try (stop_hook_active) so it never loops.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { findProject, log, samePath } from '../scripts/lib/config.mjs';

const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0111/g, 'd').replace(/\u0110/g, 'D').toLowerCase();
const ITEM = /^\s*[-*]\s+\[( |x|X)\]\s*(.*)$/;
const REPORT = /work\/[^\s`'")]+?\/05-verify-[^\s`'")]+?\.(json|md)/;

function git(args, cwd) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return r.status === 0 ? r.stdout : null;
}

function planFiles(root) {
  const files = [path.join(root, 'PLAN.md')];
  const dir = path.join(root, 'plans');
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir).sort()) if (f.endsWith('.md')) files.push(path.join(dir, f));
  return files.filter((f) => fs.existsSync(f));
}

/** Done items checked by the verifier: [{file, title, text}]. */
function verifierItems(file) {
  const out = [];
  let cur = null;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = ITEM.exec(line);
    if (m) {
      cur = { file, done: m[1] !== ' ', title: m[2].trim(), lines: [] };
      out.push(cur);
    } else if (/^\s*#/.test(line)) cur = null;
    else if (cur) cur.lines.push(line);
  }
  return out
    .filter((i) => i.done && i.lines.some((l) => /kiem boi\s*:\s*.*\bverifier\b/.test(fold(l))))
    .map((i) => ({ file, title: i.title, text: i.lines.join('\n') }));
}

function reportProblem(root, text) {
  const result = text.split('\n').find((l) => /ket qua\s*:/.test(fold(l))) ?? '';
  const m = REPORT.exec(result.replace(/\\/g, '/'));
  if (!m) return 'its PASS line names no run-verify report (work/<task-id>/05-verify-<n>.json)';
  const json = path.join(root, m[0].replace(/\.md$/, '.json'));
  if (!fs.existsSync(json)) return `report ${m[0]} does not exist`;
  let report;
  try { report = JSON.parse(fs.readFileSync(json, 'utf8')); } catch { return `report ${m[0]} cannot be parsed`; }
  if (report.result !== 'PASS' && report.result !== 'PASS-FLAGGED') return `report ${m[0]} says ${report.result ?? 'no result'}`;
  if (typeof report.head !== 'string' || !/^[0-9a-f]{40}$/.test(report.head)) return `report ${m[0]} has no HEAD hash`;
  if (spawnSync('git', ['merge-base', '--is-ancestor', report.head, 'HEAD'], { cwd: root }).status !== 0) {
    return `report ${m[0]} verified ${report.head.slice(0, 12)}, which is not in the history of the current HEAD`;
  }
  return null;
}

function leftovers(root) {
  const merged = new Set((git(['branch', '--merged', 'HEAD', '--format=%(refname:short)'], root) ?? '').split('\n').filter(Boolean));
  const notes = [];
  const wt = git(['worktree', 'list', '--porcelain'], root) ?? '';
  for (const block of wt.split(/\n\n+/)) {
    const p = /^worktree (.+)$/m.exec(block)?.[1];
    const b = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1];
    if (!p || samePath(p, root)) continue;
    const rel = path.relative(root, p).replace(/\\/g, '/');
    if (rel.startsWith('.claude/worktrees/') && b && merged.has(b)) notes.push(`worktree ${rel} (branch ${b}, merged): git worktree remove ${rel}`);
  }
  const used = new Set(wt.split('\n').filter((l) => l.startsWith('branch refs/heads/')).map((l) => l.slice(18)));
  for (const b of merged) {
    if ((/^cs\/.+-\d+$/.test(b) || b.startsWith('worktree-agent-')) && !used.has(b)) notes.push(`branch ${b} (merged): git branch -d ${b}`);
  }
  return notes;
}

function main() {
  let input = {};
  try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { return; }
  if (input.agent_id || input.stop_hook_active) return;
  const project = findProject(input.cwd || process.cwd());
  if (!project) return;
  const root = project.root;
  const problems = [];
  for (const file of planFiles(root)) {
    for (const item of verifierItems(file)) {
      const p = reportProblem(root, item.text);
      if (p) problems.push(`${path.relative(root, file).replace(/\\/g, '/')}: "${item.title.slice(0, 60)}": ${p}`);
    }
  }
  const notes = leftovers(root);
  if (problems.length) {
    const reason = 'coding-claude: a PLAN item marked PASS by the verifier is not backed by a passing run-verify report:\n- '
      + problems.join('\n- ') + '\nRun the verifier on the gate hash and cite its report, or set the item back to [ ] with FAIL.'
      + (notes.length ? '\nAlso clean up after merging:\n- ' + notes.join('\n- ') : '');
    log({ hook: 'check-plan', decision: 'block', problems: problems.length });
    process.stdout.write(JSON.stringify({ decision: 'block', reason }));
  } else if (notes.length) {
    process.stdout.write(JSON.stringify({ systemMessage: 'coding-claude: merged builder work not cleaned up (build.md, Cleanup):\n- ' + notes.join('\n- ') }));
  }
}

try { main(); } catch (err) { log({ hook: 'check-plan', error: String(err?.stack || err) }); }
process.exit(0);
