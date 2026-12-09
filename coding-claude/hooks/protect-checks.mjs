// PreToolUse (Edit|Write|MultiEdit|NotebookEdit): guard protected_paths, check-config files and .studio/**.
// Builder: denied on existing protected files and anything outside its own worktree.
// Everyone else: asked to confirm edits to existing protected files and edits in another git repository
// that has no .studio/project.json of its own (not asked under the OS temp directory).
// New files under protected_paths are allowed for every agent.
// With .studio/modules.json: files in a locked module are denied for every agent; files outside the
// task scope (work/<task-id>/scope.json of the cs/<task-id>[-n] branch) are denied for the builder
// and asked for everyone else.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  TEST_LIKE, checkConfigKind, findProject, gitTop, isStudioPath, matchPath, preToolUse, relToRoot, runHook, samePath,
} from '../scripts/lib/config.mjs';
import { findTaskScopeFile, loadModules, loadScope, scopeProblem } from '../scripts/lib/modules.mjs';

const BUILDER = 'coding-claude:builder';

function nearestDir(p) {
  let d = path.dirname(p);
  while (!fs.existsSync(d)) {
    const up = path.dirname(d);
    if (up === d) break;
    d = up;
  }
  return d;
}

const ask = (reason) => preToolUse({ permissionDecision: 'ask', permissionDecisionReason: reason });

function approvedTestChange(project, rel) {
  try {
    const task = findTaskScopeFile(project.root);
    if (!task?.file || path.basename(path.dirname(task.file)) !== task.branch.slice(3)) return false;
    const list = JSON.parse(fs.readFileSync(task.file, 'utf8')).approved_test_changes;
    const norm = (p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
    return Array.isArray(list) && list.some((p) => norm(p) === norm(rel));
  } catch {
    return false;
  }
}

/** Deny or ask output for locked/out-of-scope edits, a warning string, or null. */
function moduleCheck(project, rel, isBuilder) {
  if (isStudioPath(rel) || rel.startsWith('work/') || rel === 'PLAN.md' || /^plans\/[^/]+\.md$/.test(rel)) return null;
  try {
    const reg = loadModules(project.root);
    if (!reg) return null;
    const locked = scopeProblem(rel, reg, null);
    if (locked) {
      return preToolUse({ permissionDecision: 'deny', permissionDecisionReason: `coding-claude: "${rel}": ${locked}. Report to Lead; only the owner unlocks modules.` });
    }
    const task = findTaskScopeFile(project.root);
    if (task && !task.file) {
      return `coding-claude WARNING: no work/<task-id>/scope.json found for branch "${task.branch}"; the task scope is not enforced for "${rel}".`;
    }
    const scopeFile = task?.file;
    const problem = scopeFile ? scopeProblem(rel, reg, loadScope(scopeFile, reg)) : null;
    if (!problem) return null;
    if (isBuilder) {
      return preToolUse({ permissionDecision: 'deny', permissionDecisionReason: `coding-claude: "${rel}": ${problem} (${scopeFile}). Stop and report to Lead instead of editing it.` });
    }
    return ask(`coding-claude: "${rel}": ${problem}. Out-of-scope edits FAIL verification; confirm only if the owner approved widening the scope.`);
  } catch (err) {
    return ask(`coding-claude: module registry or task scope could not be read (${err.message}); confirm the edit to "${rel}".`);
  }
}

function protectedPath(project, rel, abs, isBuilder, unattended) {
  const { config, broken } = project;
  const studio = isStudioPath(rel);
  const cfg = checkConfigKind(rel, config);
  let pattern = studio ? '.studio/**' : matchPath(rel, config.protected_paths);
  if (!pattern && broken && TEST_LIKE.test(rel)) pattern = 'test-like path (config broken)';
  if (!pattern && cfg) pattern = `check config: ${cfg.kind}`;
  if (!pattern) return null;
  const note = broken ? ' [.studio/project.json is unparseable: fix it first; defaults applied]' : '';

  if (isBuilder) {
    const exists = fs.existsSync(abs);
    const hard = studio || !cfg || cfg.hard; // manifests (package.json ...) are asked, not denied
    if (hard && (studio || exists || (cfg && cfg.hard))) {
      return preToolUse({
        permissionDecision: 'deny',
        permissionDecisionReason: `builder may not modify protected checks ("${rel}", ${pattern}); report to Lead and list the needed change in your handoff${note}`,
      });
    }
  }
  if (!studio && !cfg && !broken && !fs.existsSync(abs)) return null;
  if (!isBuilder && !studio && !cfg && !broken && approvedTestChange(project, rel)) {
    return preToolUse({ additionalContext: `coding-claude: "${rel}" is listed in approved_test_changes (owner approved it at M1). The verifier will flag this change and the reviewer examines it.` });
  }
  if (unattended && !studio && cfg && !cfg.hard && !matchPath(rel, config.protected_paths)) {
    return preToolUse({ additionalContext: `coding-claude: "${rel}" is a ${cfg.kind}; allowed in an unattended run. The verifier flags changes to its check configuration and the reviewer examines them.` });
  }
  return ask(`coding-claude: "${rel}" is a protected check path (${pattern}). Loosening, skipping or deleting tests needs owner approval; confirm only if the owner approved it. Verifier will flag this change.${note}`);
}

runHook('protect-checks', (input, { root, run }) => {
  const file = input.tool_input?.file_path || input.tool_input?.notebook_path;
  if (typeof file !== 'string') return null;
  const cwd = input.cwd || root;
  const abs = path.resolve(cwd, file);
  const isBuilder = input.agent_type === BUILDER;

  const mine = gitTop(cwd);
  const theirs = gitTop(nearestDir(abs));
  if (isBuilder && !samePath(mine, theirs)) {
    return preToolUse({
      permissionDecision: 'deny',
      permissionDecisionReason: `builder may write only inside its own worktree (${mine ?? 'unknown'}); "${abs}" is outside. Report to Lead.`,
    });
  }
  if (!isBuilder && mine && theirs && !samePath(mine, theirs) && relToRoot(os.tmpdir(), abs) === null && !findProject(nearestDir(abs))) {
    return ask(`coding-claude: "${abs}" is in another git repository (${theirs}), outside the current one (${mine}). Confirm the cross-repo edit.`);
  }

  // Config and root come from the file's own repository (worktree vs main, `..` paths).
  const project = findProject(nearestDir(abs));
  if (!project) return null;
  const rel = relToRoot(project.root, abs);
  if (rel === null) return null;
  if (rel.toLowerCase() === 'lessons.md') {
    return isBuilder
      ? preToolUse({ permissionDecision: 'deny', permissionDecisionReason: 'LESSONS.md is written by Lead only; report the lesson to Lead.' })
      : null;
  }

  const mod = moduleCheck(project, rel, isBuilder);
  if (mod && typeof mod === 'object') return mod;
  const out = protectedPath(project, rel, abs, isBuilder, Boolean(run) && !run.broken && run.run.unattended === true);
  const decision = out?.hookSpecificOutput?.permissionDecision;
  if (decision === 'deny') return out;
  const modAsk = mod?.hookSpecificOutput?.permissionDecisionReason;
  if (modAsk || decision === 'ask') {
    const prev = out?.hookSpecificOutput?.permissionDecisionReason;
    return ask([typeof mod === 'string' ? mod : modAsk, prev].filter(Boolean).join('\n'));
  }
  return mod ? preToolUse({ additionalContext: mod }) : out;
}, () => ask('coding-claude: protect-checks hit an internal error and could not check this edit; the file may be protected (tests, check config, .studio/**). Confirm to proceed.'));
