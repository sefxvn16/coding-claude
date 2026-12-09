// Verifier report helpers: --out path checks and the Markdown rendering of a run-verify report.
import fs from 'node:fs';
import path from 'node:path';

export class ConfigError extends Error {}

export const markdownOut = (out) => out.replace(/\.json$/i, '') + '.md';

function realDestination(file) {
  let ancestor = file;
  const missing = [];
  for (;;) {
    try {
      fs.lstatSync(ancestor);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const parent = path.dirname(ancestor);
      if (parent === ancestor) throw error;
      missing.unshift(path.basename(ancestor));
      ancestor = parent;
      continue;
    }
    return path.join(fs.realpathSync(ancestor), ...missing);
  }
}

export function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

export function resolveReportOut(root, out) {
  const resolved = path.resolve(root, out);
  const work = path.resolve(root, 'work');
  const realWork = path.join(fs.realpathSync(root), 'work');
  for (const target of [resolved, markdownOut(resolved)]) {
    if (!inside(work, target)) throw new ConfigError('--out must resolve inside the project work/ directory');
    try {
      if (fs.lstatSync(target).isSymbolicLink()) throw new ConfigError('--out report targets must not be symlinks');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    try {
      const st = fs.lstatSync(target);
      if (st.isFile() && st.nlink > 1) throw new ConfigError('--out report targets must not be hardlinked (link count > 1)');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (!inside(realWork, realDestination(target))) {
      throw new ConfigError('--out must resolve inside the real project work/ directory');
    }
  }
  return resolved;
}

export function toMarkdown(r) {
  const L = [
    `# Verify: ${r.result}${r.result === 'PASS-FLAGGED' ? ' (needs reviewer/Lead review of flags)' : ''}`, '',
    `- HEAD: ${r.head}${r.dirty ? ' (working tree has uncommitted changes outside work/ and root PLAN.md)' : ''}`,
    `- Base: ${r.base}  Merge-base: ${r.mergeBase}`,
  ];
  if (r.invalidReason) L.push(`- INVALID: ${r.invalidReason}`);
  L.push('', '## Commands');
  if (!r.commands.length) L.push('- (none configured)');
  for (const c of r.commands) L.push(`- ${c.ok ? 'PASS' : 'FAIL'} ${c.name}: \`${c.command}\` (exit ${c.exitCode}${c.timedOut ? ', TIMED OUT' : ''}${c.failOutput?.length ? `, output contains: ${c.failOutput.join(', ')}` : ''}, ${c.seconds}s)`);
  for (const c of r.commands.filter((x) => !x.ok)) L.push('', `### ${c.name} output (tail)`, '```', c.outputTail, '```');
  if (r.redChecks.length) {
    L.push('', `## Red check: ${r.redChecks.length} test commit(s), ${r.redChecks.filter((c) => !c.ok).length} failed`);
    for (const c of r.redChecks) {
      L.push(`- ${c.ok ? 'PASS' : 'FAIL'} ${c.commit.slice(0, 12)}: ${c.reason}${c.exitCode === null ? '' : ` (exit ${c.exitCode}${c.failOutput.length ? `, output contains: ${c.failOutput.join(', ')}` : ''}, ${c.seconds}s)`}`);
      L.push('', `### ${c.commit.slice(0, 12)} output (tail)`, '```', c.outputTail, '```');
    }
  }
  L.push('', `## Rules (.studio/project.json "rules"): ${r.ruleViolations.length} violation(s)`);
  for (const v of r.ruleViolations) L.push(`- FAIL [${v.rule}] ${v.file}:${v.line}: ${v.text}${v.message ? ` (${v.message})` : ''}`);
  for (const id of r.rulesSkipped) L.push(`- FLAGGED [${id}] added_only rule not checked: could not diff ${r.base.slice(0, 12)}...HEAD`);
  L.push('', `## Changes: ${r.changedFiles.length} file(s), ${r.flagged.length} flagged`);
  for (const f of r.flagged) L.push(`- FLAGGED ${f.status} ${f.path} [${f.source}] (${f.scope}): ${f.reasons.join('; ')}`);
  if (r.modules) {
    L.push('', `## Modules: scope ${r.modules.scope ? r.modules.scope.modules.join(', ') || '(files only)' : '(none given: only locked modules checked)'}, dependency_check ${r.modules.dependencyCheck}`);
    if (r.modules.missingScope) L.push(`- FLAGGED: ${r.modules.missingScope} exists but --scope was not given; rerun with --scope`);
    L.push(`- Scope/lock violations (FAIL): ${r.modules.scopeViolations.length}`);
    for (const v of r.modules.scopeViolations) L.push(`  - ${v.status} ${v.path}: ${v.reason}`);
    L.push(`- Dependency violations (${r.modules.dependencyCheck === 'block' ? 'FAIL' : 'flagged'}): ${r.modules.dependencyViolations.length}`);
    for (const v of r.modules.dependencyViolations) L.push(`  - ${v.file}: ${v.reason} (${v.target})`);
  }
  return L.join('\n') + '\n';
}
