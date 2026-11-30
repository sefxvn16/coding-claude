import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const MIN_STALE_MS = 30 * 60 * 1000;
const MARGIN_MS = 10 * 60 * 1000;

export function staleMs(config) {
  const seconds = Object.values(config?.timeouts ?? {}).filter((x) => typeof x === 'number' && Number.isFinite(x));
  const longest = seconds.length ? Math.max(...seconds) * 1000 : 0;
  return Math.max(MIN_STALE_MS, longest + MARGIN_MS);
}

export function workDir(dir) {
  const r = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0 || !r.stdout.trim()) return null;
  return path.join(path.dirname(path.resolve(dir, r.stdout.trim())), 'work');
}

export function readRun(dir) {
  const work = workDir(dir);
  if (!work) return null;
  const file = path.join(work, 'run.json');
  if (!fs.existsSync(file)) return null;
  const state = { work, run: {}, broken: false, beat: path.join(work, 'run.beat'), log: path.join(work, 'run.delegations') };
  try {
    const run = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!run || typeof run !== 'object' || Array.isArray(run)) throw new Error('not an object');
    state.run = run;
  } catch {
    state.broken = true;
  }
  return state;
}

export const isUnattended = (state) => Boolean(state) && (state.broken || state.run.unattended === true);

export function heldByOther(state, sessionId, stale, now = Date.now()) {
  try {
    const age = now - fs.statSync(state.beat).mtimeMs;
    if (age >= stale) return null;
    const session = fs.readFileSync(state.beat, 'utf8').trim();
    if (!session || !sessionId || session === sessionId) return null;
    return { session, minutes: Math.floor(age / 60000) };
  } catch {
    return null;
  }
}

export function beat(state, sessionId) {
  if (!sessionId) return;
  try { fs.writeFileSync(state.beat, sessionId); } catch { return; }
}

export function delegationCount(state) {
  try {
    return fs.readFileSync(state.log, 'utf8').split('\n').filter((l) => l.trim()).length;
  } catch (err) {
    if (err?.code === 'ENOENT') return 0;
    throw err;
  }
}

export function recordDelegation(state, agent, note) {
  const clean = (s) => String(s ?? '').replace(/[\t\r\n]+/g, ' ').slice(0, 120);
  fs.appendFileSync(state.log, `${new Date().toISOString()}\t${clean(agent)}\t${clean(note)}\n`);
}
