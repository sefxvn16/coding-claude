// Verifier command runner: git wrapper, project commands with timeouts, and the red check of test-first commits.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { outputFailures } from '../../skills/coding-claude/templates/gate/gate.mjs';
import { ConfigError } from './verify-report.mjs';

export const ORDER = ['lint', 'typecheck', 'test', 'build', 'integration'];
export const DEFAULT_TIMEOUT_S = 900;

export function git(args, cwd, allowFail = false) {
  try {
    return execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
      cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (e) {
    if (allowFail) return null;
    throw e;
  }
}

export function tail(text, lines = 30, chars = 3000) {
  const t = text.split(/\r?\n/).slice(-lines).join('\n');
  return t.length > chars ? t.slice(-chars) : t;
}

export function timeoutFor(config, name) {
  const t = config.timeouts;
  for (const v of [t?.[name], t?.default]) if (typeof v === 'number' && v > 0 && Number.isFinite(v)) return v;
  return DEFAULT_TIMEOUT_S;
}

export function runCommand(root, cmd, timeoutS) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(cmd, { cwd: root, shell: true, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let timedOut = false;
    const collect = (d) => { out += d; if (out.length > 2e6) out = out.slice(-1e6); };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', (e) => { out += String(e); });
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
        else process.kill(-child.pid, 'SIGKILL');
      } catch { /* already gone */ }
    }, timeoutS * 1000);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ exitCode: timedOut ? 124 : (code ?? 1), timedOut, out, seconds: Math.round((Date.now() - started) / 100) / 10 });
    });
  });
}

export async function runCommands(root, config) {
  const results = [];
  for (const name of ORDER) {
    const cmd = config.commands?.[name];
    if (typeof cmd !== 'string' || !cmd.trim()) continue;
    const timeoutS = timeoutFor(config, name);
    const r = await runCommand(root, cmd, timeoutS);
    const failOutput = outputFailures(config, name, r.out);
    results.push({
      name, command: cmd, exitCode: r.exitCode, ok: r.exitCode === 0 && !failOutput.length, failOutput, timedOut: r.timedOut, timeoutSeconds: timeoutS,
      seconds: r.seconds, outputTail: tail(r.out + (r.timedOut ? `\n[killed after ${timeoutS}s timeout]` : '')),
    });
  }
  return results;
}

export function resolveRedCommits(root, refs, config) {
  if (!refs.length) return [];
  const testCmd = config.commands?.test;
  if (typeof testCmd !== 'string' || !testCmd.trim()) throw new ConfigError('--expect-red needs commands.test in .studio/project.json');
  return refs.map((ref) => {
    if (!ref) throw new ConfigError('--expect-red needs a commit');
    const sha = git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], root, true)?.trim();
    if (!sha) throw new ConfigError(`--expect-red commit not found: ${ref}`);
    if (git(['merge-base', '--is-ancestor', sha, 'HEAD'], root, true) === null) throw new ConfigError(`--expect-red commit ${sha.slice(0, 12)} is not an ancestor of HEAD`);
    return sha;
  });
}

export async function redCheck(root, config, sha) {
  const parent = path.join(root, '.claude', 'worktrees');
  fs.mkdirSync(parent, { recursive: true });
  const dir = fs.mkdtempSync(path.join(parent, 'cc-red-'));
  const check = { commit: sha, ok: false, reason: '', exitCode: null, failOutput: [], seconds: 0, outputTail: '' };
  try {
    git(['worktree', 'add', '--detach', dir, sha], root);
    const setup = typeof config.setup === 'string' ? config.setup.trim() : '';
    if (setup) {
      const s = await runCommand(dir, setup, timeoutFor(config, 'setup'));
      if (s.exitCode !== 0) {
        check.reason = `setup failed (exit ${s.exitCode}): red state could not be checked`;
        check.outputTail = tail(s.out);
        return check;
      }
    }
    const r = await runCommand(dir, config.commands.test, timeoutFor(config, 'test'));
    check.exitCode = r.exitCode;
    check.failOutput = outputFailures(config, 'test', r.out);
    check.seconds = r.seconds;
    check.outputTail = tail(r.out + (r.timedOut ? '\n[killed after timeout]' : ''));
    check.ok = r.exitCode !== 0 || check.failOutput.length > 0;
    check.reason = check.ok ? 'tests fail as expected' : 'tests pass before the code that should make them pass';
    return check;
  } finally {
    git(['worktree', 'remove', '--force', dir], root, true);
    fs.rmSync(dir, { recursive: true, force: true });
    git(['worktree', 'prune'], root, true);
  }
}
