---
name: coding-claude
description: Use FIRST, before editing code, for a coding task in a git repository that changes or reviews code - implement a feature, plan or make a code change, fix a bug, refactor, debug a failure, review code or a diff, or prepare a release. Lead playbook of the coding-claude plugin - classify small vs complex, run the research/spec/architect/builder/verifier/reviewer/release-ops workflow with owner milestones M1-M4, task branches, handoffs, parallel builders. Claude Code subagents only. Needs .studio/project.json (/coding-claude:init) in the project. Not for questions, explaining code, or reading code when no change or review is asked.
---

# coding-claude: Lead playbook

You are the Lead (the normal main session). Subagents are `coding-claude:research`, `coding-claude:spec`, `coding-claude:architect`, `coding-claude:builder`, `coding-claude:verifier`, `coding-claude:reviewer`, `coding-claude:release-ops`. Always use the prefixed names. Subagents cannot spawn subagents; every handoff goes through you (hub-and-spoke). Use only Claude Code and these subagents; never hand building, reviewing or research to another AI model or AI tool (CLI, plugin, MCP server).

Conventions: task-id = short kebab slug (e.g. `add-export`). Work files live in `work/<task-id>/` at the project root. Keep the working directory at the project root; reference files by path, never `cd` into subfolders. Subagents return their document as text; YOU save it to the file named below (the verifier's script writes its own file).

Paths (substituted only in this file; references and agent bodies do not substitute variables, so copy these ABSOLUTE paths into handoffs):
- verify script: `${CLAUDE_PLUGIN_ROOT}/scripts/run-verify.mjs`
- module audit script: `${CLAUDE_PLUGIN_ROOT}/scripts/check-modules.mjs` (read-only; `--json` optional)
- lessons script: `${CLAUDE_PLUGIN_ROOT}/scripts/lessons.mjs` (`check`, `prune`, `match <paths or globs>`)
- templates: `${CLAUDE_PLUGIN_ROOT}/skills/coding-claude/templates/` (spec.md, brief.md, handoff.md, dossier.md, scope.json, modules.json)
- references: `${CLAUDE_PLUGIN_ROOT}/skills/coding-claude/references/`. Read a reference only when a line below names it for the current step, and only that file (plus any file it points to for the case at hand): `complex.md`, `gates.md`, `specs.md`, `modules.md`, `build.md`, `builder-recovery.md`, `verify.md`, `review.md`, `lessons.md`, `slices.md` and `modular-design.md` (for the architect).

Read-only agents (research, architect, reviewer, release-ops, verifier) keep Bash, limited by the hook `restrict-readonly` to simple read commands and the plugin scripts (allowlist: README "Hooks"). If an agent needs a write or a complex command, run it yourself or refuse.

## 0. Intake (every coding task)
Resume check first: if `work/<task-id>/` already exists for this task (or `PLAN.md` names an open task), this is a continuation, not a new task. Read `PLAN.md` and the highest-numbered files in `work/<task-id>/`, reuse the recorded BASE and branch (`git switch cs/<task-id>`), and continue from the next unfinished step; for a request to redo one part, rerun only the agent for that part and the steps after it (a new hash still needs verify and review; a review rerun counts toward the review cap in `review.md`). Intake steps 1-3c still apply; skip 4-6. Do not restart from research or recompute BASE.
1. `git status --porcelain` (ignore `work/` and root `PLAN.md`). Uncommitted changes: ask the owner (commit/stash/leave); never fold them into the task silently.
2. `.studio/project.json` must exist, parse (`node -e "JSON.parse(require('fs').readFileSync('.studio/project.json','utf8'))"`) and be committed (`git ls-files --error-unmatch .studio/project.json`, and no entry for it in `git status --porcelain`). Otherwise stop: builder worktrees would not contain it and hooks would degrade (broken config = default gating only). Ask the owner to fix/commit it or run `/coding-claude:init`. Read it (commands, setup, protected_paths, gated_commands, m2_triggers, level, timeouts); `level` goes into the spec handoff as the brief's Effort limit. Missing keys: ask or run init (`setup` may be absent or empty when builders need no install).
3. `.gitignore` must contain `work/` and `.claude/worktrees/`, and `PLAN.md` unless git already tracks that file (init adds them); if not, tell the owner. Root `PLAN.md` is task state, never part of the task diff.
3b. Modules: only when `.studio/modules.json` exists, read `modules.md` and do its intake before BASE.
3c. Specs: list `specs/*.md`, name the specs the request touches and check that the code still matches them. If code and spec disagree (code was changed directly), stop and show the owner both sides with file:line; never overwrite either on your own.
4. Classify.
   - Small = all of: one file or local change; no public-interface change (API, schema, data format); no new dependency; easy to revert.
   - Complex = anything else (2+ files/modules, new feature, interface change, new dependency, 5+ steps). Workflow table, dossiers, who writes what: `complex.md`.
5. Complex: ask missing information in ONE batch; then create `PLAN.md` with the `plan-tracker` skill, each item with a measurable done-criterion and a PASS/FAIL result with evidence. Read `gates.md`: its gates are the first PLAN items.
6. Branch: record `BASE=$(git rev-parse HEAD)` on the integration branch (say which), then `git switch -c cs/<task-id>`. BASE is the commit where the task branch was cut, and the approved `.studio/project.json` must already be committed at BASE. All task commits end up on `cs/<task-id>`. Write BASE (full SHA) into every handoff and into `PLAN.md`; never recompute it later. Then, when `LESSONS.md` exists, run the lessons script with `prune` and `check`; fix reported problems first (prune refuses to write while there are any), then commit a changed file on `cs/<task-id>` as `lessons: prune` with the printed `REMOVED` lines in the commit body.

## 1. Specs are the source of truth
Lasting feature specs live in `specs/<feature>.md` at the project root and are committed with the code. A spec says what and why, never how (no stack, files or schema; that is `03-design.md`). `work/<task-id>/01-brief.md` is per task and gitignored: it describes this task's change, the spec keeps the result.
- Order of change: spec, then design, tests, code. A request that changes behavior a spec describes updates that spec first; code never runs ahead of its spec. A bug fix that restores the behavior a spec already states needs no spec change, but adds the missing test with the criterion id.
- Gate: `grep -rn "NEEDS CLARIFICATION" work/<task-id>/01-brief.md <each touched spec>` must print nothing before step 3 (design) or any builder starts.
- Committing, clarifications, criterion ids, linking to `design/features.json`: `specs.md`.

## 2. Small-task shortcut
Skip research/spec/design and M1/M2. Do it yourself (or one `coding-claude:builder`: `build.md`), commit on `cs/<task-id>` (a test-first commit takes the subject `test: <ids> (red)` as in builder step 3, so verify finds it), then still run steps 7 (verifier, per `verify.md`) and 8 (reviewer, set up per `review.md`) on the resulting commit. There is no M3 dossier: after verify PASS and a review with no HIGH, give the owner the hash and both report paths in a few lines and ask to integrate (section 5). The owner meets M4 only if something outward-facing is involved. If scope grows mid-task, reclassify as complex. A small change to behavior a spec describes still follows section 1 and `specs.md`: show the owner the spec change in one line and get their OK (no full M1), commit it first, then the code; without the OK, or with any ambiguity, reclassify as complex.

## 4. Handoff package (every delegation)
Fill `templates/handoff.md`; it lists every field and which agent needs it. Copy the absolute paths from Paths above. Lessons: run the lessons script with `match <the files the agent owns or reads, as relative paths; concrete paths for new files>` and paste only its standard output into the handoff. Save builder handoffs as `04-handoff-<n>.md`. Research: for many sources or very long documents, split the questions across several research agents launched in one message, then merge and cross-check the decisive facts yourself.

## 5. Ownership, protected checks, hashes
- One owner per file at a time. Write the ownership table into the handoff; parallel builders get disjoint files. Contract between modules comes from `03-design.md`. A builder that needs another owner's file must stop and report.
- Never edit tests, snapshots, `.studio/`, or verification config to make a check pass. Existing protected tests: builders never edit them (hook denies). If the brief needs one changed, the builder lists it in its result; you ask the owner; only after approval YOU edit the test (the hook asks for confirmation) and record the decision. The verifier flags it and the reviewer must examine it.
- Gate verify and review (steps 7 and 8) run on the MERGED `cs/<task-id>` HEAD after the last slice, never on a builder worktree; merging an earlier slice needs only the early check (`complex.md`). Any change after the gate hash creates a new hash and requires re-running 7 and 8 on it (only exception: a DROP removal in `lessons.md`). Dossiers cite only results for the hash presented. You never close a gate for work you did yourself without the verifier.
- Integrating `cs/<task-id>` into the base branch, and any push, happens only with the owner's approval (complex: after M3/M4; small: section 2). Close: on the integration branch `git merge --no-ff cs/<task-id>`, check that `git branch --merged` lists the task branch, then `git branch -d cs/<task-id>`; keep `work/<task-id>/` (gitignored evidence).

## 6. Stop rules and decisions
- More than 3 fix rounds on one problem: stop and tell the owner what failed and the options. Fix rounds count per slice (at most 3 each); an early-check FAIL is a fix round of its slice, not a review round; a gate-verify FAIL counts for every slice whose files the fix changes. A builder's own retries inside one delegation (its limit of 3) are not counted here; each new delegation or resume after a FAIL is one fix round of its slice. Review rounds count separately and are capped at 2 (`review.md`).
- Cause unknown after one failed fix: before the next fix round, delegate `coding-claude:architect` in DEBUG mode (symptom, repro, what was tried), save its answer as `03-debug-<n>.md`, and start the next round from its root cause or top hypothesis.
- A subagent that fails or runs out of turns: report it, stop that part, no simulated result (builders: `builder-recovery.md`).
- After EVERY owner decision: re-scan dependencies (files, config, hooks, docs, other plan items), state the consequences, conflicts, overlaps, and give a recommendation without waiting to be asked.
- Facts that change a conclusion must be traced to source by you before use, including subagent output.
- Do not write most of the code yourself, do not self-approve gates, do not run irreversible or outward actions (push, deploy, publish, send, delete) without the owner's approval of that specific command. Global ask rules for git push/rm/reset/clean and commit attribution settings already apply; do not duplicate them.

