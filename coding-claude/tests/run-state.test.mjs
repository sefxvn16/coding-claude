import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const plugin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const here = path.resolve(plugin, '..', '.sandbox', 't_run');
fs.rmSync(here, { recursive: true, force: true });
fs.mkdirSync(path.join(here, '.studio'), { recursive: true });
fs.mkdirSync(path.join(here, 'work'), { recursive: true });
spawnSync('git', ['init', '-q'], { cwd: here });
const template = path.join(plugin, 'skills/coding-claude/templates/project.json');
const projectJson = path.join(here, '.studio/project.json');
fs.copyFileSync(template, projectJson);

const fails = [];
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + extra)); if (!ok) fails.push(name); };
const hook = (file, input) => spawnSync('node', [path.join(plugin, 'hooks', file)], { input: JSON.stringify({ cwd: here, ...input }), encoding: 'utf8' }).stdout;
const decision = (out) => { try { return JSON.parse(out).hookSpecificOutput.permissionDecision ?? 'context'; } catch { return 'none'; } };
const agent = (session, type = 'coding-claude:builder', extra = {}) => hook('limit-delegations.mjs', { session_id: session, tool_name: 'Agent', tool_input: { subagent_type: type, description: 'slice 1' }, ...extra });
const edit = (session, rel, extra = {}) => hook('protect-checks.mjs', { session_id: session, tool_name: 'Edit', tool_input: { file_path: path.join(here, rel) }, ...extra });
const bash = (session, command, extra = {}) => hook('gate-commands.mjs', { session_id: session, tool_name: 'Bash', tool_input: { command }, ...extra });
const runFile = path.join(here, 'work/run.json');
const runJson = (o) => fs.writeFileSync(runFile, JSON.stringify(o));
const beat = path.join(here, 'work/run.beat');
const dlog = path.join(here, 'work/run.delegations');
const lines = () => fs.readFileSync(dlog, 'utf8').trim().split('\n').length;

check('no run.json: silent', agent('A') === '');
check('no run.json: nothing recorded', !fs.existsSync(dlog));

runJson({ task: 't', unattended: false, delegation_ceiling: 2 });
let o = agent('A');
check('attended, 1 of 2: context', decision(o) === 'context' && o.includes('1 of 2'), o);
check('attended: no beat file', !fs.existsSync(beat));
check('other agent type not counted', agent('A', 'Explore') === '');
check('subagent caller not counted', agent('A', 'coding-claude:builder', { agent_type: 'coding-claude:builder' }) === '');
o = agent('A');
check('2 of 2: context', o.includes('2 of 2'), o);
o = agent('A');
check('3rd: deny at ceiling', decision(o) === 'deny' && o.includes('ceiling reached'), o);
check('denied call not recorded', lines() === 2);

runJson({ task: 't', unattended: false, delegation_ceiling: null });
o = agent('A');
check('no ceiling: counted, allowed', decision(o) === 'context' && o.includes('no ceiling'), o);
runJson({ task: 't', unattended: false, delegation_ceiling: '14' });
o = agent('A');
check('ceiling of the wrong type: denied', decision(o) === 'deny' && o.includes('positive whole number'), o);

runJson({ task: 't', unattended: false, delegation_ceiling: 9 });
check('attended: .studio edit asks', decision(edit('A', '.studio/project.json')) === 'ask');
check('attended: package.json edit asks', decision(edit('A', 'package.json')) === 'ask');
check('attended: npm publish asks', decision(bash('A', 'npm publish')) === 'ask');

fs.rmSync(dlog, { force: true });
runJson({ task: 't', unattended: true, delegation_ceiling: 5 });
o = edit('A', '.studio/project.json');
check('unattended: .studio edit denied, Lead told to park', decision(o) === 'deny' && o.includes('Add a waiting item to PLAN.md'), o);
check('unattended: beat holds session A', fs.existsSync(beat) && fs.readFileSync(beat, 'utf8') === 'A');
o = edit('A', 'package.json');
check('unattended: package.json edit allowed with a note', decision(o) === 'context' && o.includes('unattended'), o);
o = bash('A', 'npm publish');
check('unattended: npm publish denied', decision(o) === 'deny', o);
o = bash('A', 'npm publish', { agent_type: 'coding-claude:builder' });
check('unattended: subagent told to report, not to edit PLAN.md', decision(o) === 'deny' && o.includes('report it to Lead') && !o.includes('PLAN.md'), o);
check('unattended: plain command silent', bash('A', 'git status') === '');

o = agent('B');
check('session B while A holds: delegation denied', decision(o) === 'deny' && o.includes('another session'), o);
o = bash('B', 'git status');
check('session B while A holds: shell denied', decision(o) === 'deny' && o.includes('another session'), o);
o = edit('B', 'src/a.js');
check('session B while A holds: edit denied', decision(o) === 'deny' && o.includes('another session'), o);
check('B did not take the beat', fs.readFileSync(beat, 'utf8') === 'A');
check('B was not counted', !fs.existsSync(dlog));
check('A still delegates', decision(agent('A')) === 'context');
const old = new Date(Date.now() - 31 * 60 * 1000);
fs.utimesSync(beat, old, old);
o = agent('B');
check('stale beat: B takes over', decision(o) === 'context' && fs.readFileSync(beat, 'utf8') === 'B', o);
check('A is now locked out', decision(bash('A', 'git status')) === 'deny');
fs.rmSync(beat);
check('released beat: A can start again', decision(agent('A')) === 'context' && fs.readFileSync(beat, 'utf8') === 'A');

const cfg = JSON.parse(fs.readFileSync(template, 'utf8'));
fs.writeFileSync(projectJson, JSON.stringify({ ...cfg, timeouts: { default: 900, test: 3600 } }));
const fresh = new Date(Date.now() - 45 * 60 * 1000);
fs.utimesSync(beat, fresh, fresh);
check('long configured timeout stretches the stale limit', decision(bash('B', 'git status')) === 'deny');
fs.writeFileSync(projectJson, JSON.stringify(cfg));
fs.rmSync(beat);

fs.writeFileSync(runFile, '{broken');
o = edit('A', '.studio/project.json');
check('broken run.json: ask becomes deny', decision(o) === 'deny' && o.includes('cannot be parsed'), o);
o = agent('A');
check('broken run.json: delegation denied', decision(o) === 'deny' && o.includes('cannot be parsed'), o);
check('broken run.json: no beat written', !fs.existsSync(beat));
fs.rmSync(runFile);

const probe = () => decision(edit('A', 'src/a.spec.js'));
check('valid config: plain source file passes', probe() === 'none', probe());
fs.writeFileSync(projectJson, JSON.stringify({ ...cfg, unattended: { weekly_stop_percent: 90 } }));
check('valid unattended config: not broken', probe() === 'none', probe());
for (const [name, bad] of [
  ['wrong type', { weekly_stop_percent: 'x' }],
  ['unknown key', { weekly_stop_precent: 90 }],
  ['percent above 100', { weekly_stop_percent: 120 }],
  ['soft not below hard', { rollover_soft_tokens: 400000 }],
]) {
  fs.writeFileSync(projectJson, JSON.stringify({ ...cfg, unattended: bad }));
  check(`invalid unattended config (${name}): treated as broken`, probe() === 'ask', probe());
}

fs.writeFileSync(projectJson, JSON.stringify(cfg));
fs.rmSync(runFile, { force: true });
const verifyScript = path.join(plugin, 'scripts', 'run-verify.mjs');
const readonly = (command, type = 'coding-claude:verifier') => decision(hook('restrict-readonly.mjs', { session_id: 'A', agent_type: type, tool_name: 'Bash', tool_input: { command } }));
for (const [name, p] of [
  ['forward slashes', verifyScript.replace(/\\/g, '/')],
  ['backslashes', verifyScript.replace(/\//g, '\\')],
  ['mixed separators', plugin.replace(/\//g, '\\') + '/scripts/run-verify.mjs'],
]) check(`verifier: plugin script path with ${name} allowed`, readonly(`node "${p}" --base HEAD`) === 'none', readonly(`node "${p}" --base HEAD`));
check('verifier: another script with backslashes denied', readonly(`node "${plugin.replace(/\//g, '\\')}\\scripts\\lessons.mjs" check`) === 'deny');
check('reviewer: run-verify denied', readonly(`node "${verifyScript.replace(/\\/g, '/')}" --base HEAD`, 'coding-claude:reviewer') === 'deny');

// protect-checks: new files under protected_paths pass for every agent; existing ones are asked (main) or denied (builder).
fs.mkdirSync(path.join(here, 'tests'), { recursive: true });
fs.writeFileSync(path.join(here, 'tests', 'old.test.js'), '');
check('main: new test file allowed', decision(edit('A', 'tests/new.test.js')) === 'none', edit('A', 'tests/new.test.js'));
check('builder: new test file allowed', decision(edit('A', 'tests/new.test.js', { agent_type: 'coding-claude:builder' })) === 'none');
check('main: existing test file asked', decision(edit('A', 'tests/old.test.js')) === 'ask');
check('builder: existing test file denied', decision(edit('A', 'tests/old.test.js', { agent_type: 'coding-claude:builder' })) === 'deny');
const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-tmp-'));
spawnSync('git', ['init', '-q'], { cwd: tmpRepo });
const tmpEdit = hook('protect-checks.mjs', { session_id: 'A', tool_name: 'Write', tool_input: { file_path: path.join(tmpRepo, 'a.txt') } });
check('main: repository under the OS temp dir not asked', decision(tmpEdit) !== 'ask', tmpEdit);
fs.rmSync(tmpRepo, { recursive: true, force: true });

fs.rmSync(here, { recursive: true, force: true });
console.log(fails.length ? `\nFAILED: ${fails.join('; ')}` : '\nALL PASS');
process.exit(fails.length ? 1 : 0);
