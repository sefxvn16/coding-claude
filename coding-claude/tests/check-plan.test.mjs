// node tests/check-plan.test.mjs : Stop hook check-plan (verifier-backed PASS, cleanup warnings).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const plugin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const here = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-plan-'));
const git = (...args) => spawnSync('git', args, { cwd: here, encoding: 'utf8' }).stdout.trim();
git('init', '-q', '-b', 'main');
git('config', 'user.email', 't@t');
git('config', 'user.name', 't');
fs.mkdirSync(path.join(here, '.studio'));
fs.copyFileSync(path.join(plugin, 'skills/coding-claude/templates/project.json'), path.join(here, '.studio/project.json'));
git('add', '.');
git('commit', '-q', '-m', 'init');
const head = git('rev-parse', 'HEAD');

const fails = [];
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + extra)); if (!ok) fails.push(name); };
const stop = (extra = {}) => spawnSync('node', [path.join(plugin, 'hooks', 'check-plan.mjs')], { input: JSON.stringify({ cwd: here, session_id: 'A', ...extra }), encoding: 'utf8' }).stdout;
const plan = (result, by = 'verifier', file = 'PLAN.md') => {
  fs.mkdirSync(path.dirname(path.join(here, file)), { recursive: true });
  fs.writeFileSync(path.join(here, file), `# PLAN\n\n- [x] T1.1 Verify gate\n  - Tiêu chí xong: verifier PASS\n  - Kết quả: ${result}\n  - Kiểm bởi: ${by}\n`);
};
const report = (result, h = head) => {
  fs.mkdirSync(path.join(here, 'work/t'), { recursive: true });
  fs.writeFileSync(path.join(here, 'work/t/05-verify-1.json'), JSON.stringify({ result, head: h }));
};
const blocked = (o) => { try { return JSON.parse(o).decision === 'block'; } catch { return false; } };

plan('PASS: chạy test đạt');
check('no report cited: block', blocked(stop()));
check('stop_hook_active: released', stop({ stop_hook_active: true }) === '');
check('subagent: skipped', stop({ agent_id: 'x' }) === '');
plan('PASS: `work/t/05-verify-1.md`');
check('cited report missing: block', blocked(stop()));
report('FAIL');
check('report FAIL: block', blocked(stop()));
report('PASS');
check('report PASS on HEAD: allow', stop() === '', stop());
report('PASS-FLAGGED');
check('report PASS-FLAGGED: allow', stop() === '');
report('PASS', 'a'.repeat(40));
check('report HEAD not in history: block', blocked(stop()));
report('PASS');
plan('PASS: chạy test đạt', 'tôi');
check('item not checked by verifier: ignored', stop() === '');
fs.rmSync(path.join(here, 'PLAN.md'));
plan('PASS: không có báo cáo', 'verifier', 'plans/T1-gate.md');
check('plans/*.md is read too: block', blocked(stop()));
fs.rmSync(path.join(here, 'plans'), { recursive: true });

git('branch', 'cs/t-1');
const o = stop();
check('merged builder branch: warning, no block', !blocked(o) && o.includes('cs/t-1'), o);
git('branch', '-d', 'cs/t-1');
check('clean: no output', stop() === '');

fs.rmSync(here, { recursive: true, force: true });
console.log(fails.length ? `\nFAILED: ${fails.join('; ')}` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
