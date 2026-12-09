# coding-claude

Claude Code plugin that turns the main session into a Lead orchestrating seven specialist subagents (`research`, `spec`, `architect`, `builder`, `verifier`, `reviewer`, `release-ops`) with owner approval at four milestones (M1 brief, M2 design, M3 acceptance, M4 outward actions). It uses only Claude Code and its subagents: no other AI model, CLI or plugin is called. Builders run in parallel worktrees; important changes get a second, adversarial reviewer on Opus.

Requirements: Claude Code 2.1.295 or later (hooks use `onFailure`), Node 20+, a git repo. No plugin dependencies.

`[Sn]` codes point to `SOURCES.md`, which holds the sources of the Claude Code and third-party behavior this plugin relies on.

0.11.0 moves feature specs from `specs/` to `design/specs/`, so every settled requirement of a project sits under one `design/` folder. Migrating a project: `git mv specs design/specs` as its own commit on the integration branch, before the next task's BASE.

## Install

### From GitHub

```bash
claude plugin marketplace add sefxvn16/coding-claude
claude plugin install coding-claude@lyna --scope local
```

### From Local Marketplace

The plugin lives in the marketplace directory `3_Plugins\Lyna` (marketplace name `lyna`).

```bash
claude plugin marketplace add "<path to this repository>" --scope local
claude plugin install coding-claude@lyna --scope local
```

`--scope local` writes to the project's `.claude/settings.local.json`, so the plugin is enabled only in that project. Run the commands from the project root. Installed from GitHub, the plugin is copied to a versioned cache (`~/.claude/plugins/cache/lyna/coding-claude/<version>`): for a new release, raise `version` in `.claude-plugin/plugin.json`, run `claude plugin marketplace update lyna`, then `claude plugin update coding-claude@lyna --scope local` in each project, and start a new session there. From a local marketplace the plugin loads in place from its folder: edits take effect at the next session start or after `/reload-plugins`, with no version change [S2].

Then in the project: `/coding-claude:init`.

## Per-project setup: `/coding-claude:init`

Creates `.studio/project.json` (commands detected from package.json, pyproject, Makefile, Cargo, go.mod), appends a block between `<!-- coding-claude:begin -->` and `<!-- coding-claude:end -->` to the project `CLAUDE.md` (to `AGENTS.md` when the project has no `CLAUDE.md`: Claude Code reads `AGENTS.md` only while no `CLAUDE.md` exists [S1], so init never creates one beside it), and adds `work/`, `.sandbox/` (the only place for temporary files), `.claude/worktrees/` and (when git does not track it) `PLAN.md` to `.gitignore`. Lead and every subagent stay inside the project repository: nothing outside it is read, searched, created or changed unless the owner gave the path, and the verifier's red-check worktree is created under `.claude/worktrees/`. Rerunning only fills missing keys and skips an existing block. Review and commit the result yourself: `.studio/project.json` must be committed (builder worktrees and the verifier only see committed config).

### `.studio/project.json`

| Key | Meaning |
|---|---|
| `level` | `simple`, `medium`, or `professional`: how much testing/docs the project expects |
| `unattended` | optional, for `/coding-claude:overnight`: `{"weekly_stop_percent": 95, "rollover_soft_tokens": 250000, "rollover_hard_tokens": 350000}` (the defaults); only these three keys, percent at most 100, soft below hard |
| `autonomy` | optional, `batched` (default) or `strict`. `batched`: Lead asks everything in one batch at M1 (each question with a default), after that decides everything a later commit can undo, settles a fork by running a throwaway under `.sandbox/` instead of asking, logs each decision in `work/<task-id>/decisions.tsv` and lists them at M3, pauses between milestones only for a push, deploy or publish, deleted data, a shared-history rewrite, an outward message, money, an unlisted protected test, `.studio/` or unlocking a module, stops at the loop limits (fix rounds, review rounds, one experiment per fork, a delegation ceiling written into `PLAN.md`), starts every handoff by sending the subagent to `skills/coding-claude/worker.md` (never ask a person; decide what can be undone and report it), leaves structural decisions (architecture, a new dependency, a public interface or schema, the design system) to the owner at M2, runs M1 on its defaults when the owner says "don't stop" or "run until done", integrates a verified and reviewed small task locally without asking, and runs all phases in one session (unattended runs roll over between sessions). `strict`: Lead asks at each step that needs a decision. In both, M2, M3, M4, the stop rules and every push stay with the owner |
| `setup` | top-level, optional: command each builder runs first in its fresh worktree (e.g. `npm ci`); init detects it from the lockfile. The verifier runs it only for red checks (`--expect-red`, in a temporary worktree), so a change to it on the task branch is CONFIG-ERROR. Not allowed for read-only agents (it is not in `commands`) |
| `commands` | `lint`, `typecheck`, `test`, `build`, `integration`; run by the verifier in this order, empty = skipped |
| `protected_paths` | globs (tests, snapshots, ...) whose changes are flagged by the verifier and confirmed through the hook's ask prompt (denied for the builder). `.studio/**` and check-config files (package.json scripts, jest/vitest/playwright/karma configs, pytest.ini, pyproject.toml, setup.cfg, tox.ini, `.github/workflows/**`, files named in `commands`, files referenced by any package.json script) are always protected |
| `gated_commands` | command globs (e.g. `vercel deploy*`, `npm publish*`) that always trigger an approval prompt; matched after normalizing wrappers (see Hooks) |
| `timeouts` | optional, seconds: `{"default": 900, "test": 1800}`; per-command limit for the verifier (default 900) |
| `m2_triggers` | conditions that require the M2 design approval |
| `rules` | `[{"id", "paths": [globs], "exclude": [globs], "forbid": "<regex>", "comment": "#", "message"}]`: tracked files matching `paths` must not contain `forbid` on any line (lines starting with `comment` skipped). Checked by the gate and the verifier (FAIL). `"added_only": true` checks only lines added since the base (`git diff <base>...HEAD`): old violations do not count, so the rule need not hold today; without a usable base it is skipped with a WARN. `/coding-claude:init` proposes starter `added_only` rules per stack (empty catch, `as any`, `@ts-ignore`, test `.skip`/`.only`, `except: pass`, `# type: ignore`, `@warning_ignore`); rules match one line at a time |
| `fail_output` | `{"<command>": ["text"]}`: the command fails when its output contains a text even with exit 0 (e.g. Godot `--import` printing `SCRIPT ERROR`) |

### `.studio/modules.json` (optional: modules, locks, task scope)

Absent = no module checks, behavior as before. Template: `skills/coding-claude/templates/modules.json`; `/coding-claude:init` can draft one.

| Key | Meaning |
|---|---|
| `modules.<id>.paths` | globs owned by the module; a file belongs to at most one module (overlap = config error); a directory is `dir/**` (a bare `src/ai` is a config error) |
| `modules.<id>.public` | files other modules may import; empty = any file |
| `modules.<id>.depends_on` | modules this one may import |
| `modules.<id>.status` | `open` or `locked`; a locked module cannot be edited by any agent |
| `modules.<id>.optional` | `true` = can be switched off while the rest runs; needs `off_test`; a non-optional module may not list it in `depends_on` |
| `modules.<id>.off_test` | test file that runs the main flow with the module switched off (part of the project's test command); the audit warns when it is missing |
| `dependency_check` | `off`, `warn` (default: PASS-FLAGGED) or `block` (FAIL) for new cross-module imports that break `depends_on`/`public` |

Design guide for core + replaceable modules, switch-off, replacement and splitting oversized code: `skills/coding-claude/references/modular-design.md`. The plugin enforces the registry; the switch itself (registry of enabled features, fallback) is code in each project.

The file is owner config: the verifier refuses (CONFIG-ERROR) when it differs from the merge-base, so unlocking is a commit on the integration branch before the task's BASE. Per task, Lead writes `work/<task-id>/scope.json` (`{"modules": [...], "files": [globs]}`, template `templates/scope.json`). Its optional `approved_test_changes` (exact repo-relative paths) works with or without a registry: see the `protect-checks` hook.

Imports are found by path only: Godot `preload`/`load`/`extends "res://..."` and `path="res://..."` in `.gd/.tscn/.tres/.gdshader` (resolved from the nearest `project.godot`), relative `import`/`require`/`from` in JS/TS/Vue/Svelte (resolved to a real file: extension-less, `index.*`, TS-ESM `.js`). Not detected: GDScript `class_name` globals, TS path aliases, packages, Python; use the project's own boundary linter (e.g. eslint-plugin-boundaries, import-linter) in `commands.lint` for those.

`node "<plugin root>/scripts/check-modules.mjs" [--json]` (read-only agents must use the exact absolute path) audits the whole repo: files and lines per module, largest files, most-changed files over the last 200 commits (split candidates), optional modules whose off_test is missing, modules owning no file, tracked files in no module, the cross-module import map, violations. Exit 0 clean, 1 violations (unless `dependency_check` is `off`), an empty module or a missing off_test, 2 config error.

The verifier counts only dependency violations the task added (compared with the file at the merge-base), ignores untracked files created by the project commands, and is PASS-FLAGGED when `work/<task-id>/scope.json` exists for the branch but `--scope` was not given. The hook warns when the branch is `cs/*` and no scope file is found.

## Quality gate for every AI (`.studio/gate.mjs`)

The hooks and the verifier run only when Claude leads. Other AI tools [S7], web chats and people bypass them. The gate puts the same checks in the repo: `/coding-claude:init` copies `templates/gate/gate.mjs` to `.studio/gate.mjs` (standalone: Node 18+ and git, no plugin import), `templates/gate/pre-push` to `.githooks/pre-push` (`git config core.hooksPath .githooks`, once per clone), adds a block to `AGENTS.md`, and on GitHub optionally `templates/gate/gate.yml` to `.github/workflows/gate.yml`.

`node .studio/gate.mjs [--rules-only] [--base <ref>]`: checks `rules` (`added_only` rules only with `--base`; the pre-push hook passes the remote branch's sha and CI the previous push or PR base, so the first push of a new branch only warns for them), runs `commands` in order with `fail_output`, and with `--base` warns about changed `protected_paths`, `.studio/**`, `.githooks/**`, `.github/workflows/**`. Per machine, `GATE_CMD_<NAME>` replaces one command (Linux CI, another OS). Exit 0 PASS, 1 FAIL, 2 config error; on GitHub Actions it prints error/warning annotations. The verifier imports `checkRules`/`outputFailures` from the template, so both apply the same rules. Bypass: `git push --no-verify` locally; CI still runs. The gate trusts the repo it runs in: an agent that edits `.studio/gate.mjs` or the workflow shows up as a watched-file warning, not a block.

## Specs: the source of truth

Each feature has a lasting spec in `design/specs/<feature>.md` (template `skills/coding-claude/templates/spec.md`), committed with the code: what and why, business rules, Given / When / Then acceptance criteria with stable ids (`<feature>/A<n>`), decisions with dates. The per-task brief in `work/<task-id>/` (gitignored) only describes the change. Rules: change order in SKILL.md section 1; intake drift check in SKILL.md intake step 3c; clarification markers, test ids, test-first in `skills/coding-claude/references/specs.md`; review drift in `agents/reviewer.md` step 3b.

## Lessons (`LESSONS.md`)

Rules learned from real failures (a FAIL at the gate verify, step 7, that needed 2 or more fix rounds, or a fixed reviewer HIGH; early checks between slices never count), one line each in `LESSONS.md` at the project root, committed by Lead in a `lessons: add` commit right after the fix. Lead writes them with evidence (task-id, report, hashes), the reviewer checks each new line (KEEP/DROP), `scripts/lessons.mjs` validates (`check`), drops stale ones (`prune`: files gone, older than 180 days, over 20) and prints only the lines that match a handoff's files (`match`). Lessons are advisory: they never skip or loosen a check and lose to the spec, project.json and CLAUDE.md. The builder may not edit the file (hook); the verifier flags every change to it (never out of scope) so the reviewer checks it. Rules: `skills/coding-claude/references/lessons.md`.

## Usage

Work normally in the project; the `coding-claude` skill triggers on coding tasks (implement, fix, refactor, review, release) in a git project; the init block in `CLAUDE.md` or `AGENTS.md` tells the main session to use it. Every task works on branch `cs/<task-id>` cut from a base SHA that Lead records; verification runs on the merged task branch with `--base <sha>`. Small tasks skip research/spec/design and M1/M2 but still get verification and review (one reviewer on Sonnet, effort medium, outside SECURITY mode). Complex tasks always run in slices (a task without a design is one slice): the architect's design names the module axis (feature or layer), data owners, contracts, error model and a Slices table; slice 0 (skeleton) commits the contract files, a minimal core and one end-to-end flow, all green; every later slice is one builder whose first commit holds only that slice's acceptance tests (red), then the code, and never touches a contract file. Between slices Lead runs `run-verify.mjs` itself as an early check (not a gate, no review); verify and review run on the hash after the last slice (again after a fix), with `--expect-red` on each slice's test commit. Slices of different modules run in parallel where the Slices table allows; a slice that changes a port runs alone and always needs M2. Lead keeps the slice table in the project's `PLAN.md`. Specs list Interactions with other features (each with a criterion id) and, for UI, a wireframe per state. Work files go to `work/<task-id>/`. Agents are addressed as `coding-claude:<name>`. Independent modules (disjoint files) each get their own `builder`, launched together so they run in parallel worktrees (Sonnet; Opus for a module marked hard). Important changes (M2 condition, SECURITY mode, large M3) get a second `reviewer` run on Opus in ADVERSARIAL mode that does not see the first review. Long web research is split across parallel `research` agents (WebSearch/WebFetch).

The skill keeps its core rules in `skills/coding-claude/SKILL.md`; step-specific detail lives in small files under `skills/coding-claude/references/` (`complex` for every complex task, `gates`, `specs`, `modules`, `slices`, `build`, `builder-recovery`, `verify`, `review`, `lessons`, `modular-design`) that Lead reads only at the step that names them, so a small task loads only SKILL.md and `review.md`. Each rule lives in one place: Lead-side rules in SKILL.md or a reference, agent-side rules in the agent file, per-delegation fields in `templates/handoff.md`.

## Unattended runs (`/coding-claude:overnight <task>`)

For a task nobody watches. Claude desktop app only (it uses the app's usage and scheduled-task tools), app open, computer awake, auto permission mode. The Lead runs the normal workflow with M1 on its defaults and M2 waiting for the owner, and:

- rolls over to a fresh session at a boundary (slice merged, milestone, gate) once the context passes `rollover_soft_tokens` (default 250000), or right after the running subagents return once it passes `rollover_hard_tokens` (default 350000); a new task always starts in a new session. The baton is `work/<task-id>/resume.md`; the next session reads only `work/run.json`, `PLAN.md`, that file, the brief and the next handoff.
- the next session is started by a one-shot scheduled task two minutes ahead (the app refuses to start a session from a turn the owner did not type) [S6]. The task must be saved in Auto mode, which happens when the session that creates it is in Auto; otherwise the run stays in its session and the morning report says so.
- sets a one-shot timer at the 5-hour limit's reset time plus 45 minutes, re-armed by each session that wakes, so a run halted by the limit or a dead session resumes; no repeating timers. Timers that have not fired are deleted when the run ends.
- needs the plugin's own folder to be readable from the project: a hook that confines the session to the repository must list that folder as readable, or the run does not start.
- stops when any weekly limit reaches `weekly_stop_percent` (default 95).
- writes `work/<task-id>/morning.md` when the run ends.

All three numbers can be set under `"unattended"` in `.studio/project.json`. State lives in `work/run.json` (task, `unattended`, `delegation_ceiling`), `work/run.beat` (heartbeat of the session holding the run, refreshed on every shell, edit and delegation call; held while it is younger than 30 minutes or the longest configured timeout plus 10 minutes, whichever is longer) and `work/run.delegations` (one line per delegation).

## Hooks

All hooks exit immediately when `.studio/project.json` is absent. If it exists but cannot be parsed ("config broken"), the hooks fall back to built-in defaults instead of failing open: `gate-commands` applies the default gated list and asks, `protect-checks` asks on every edit under `.studio/` and test-like paths (builder is denied on existing ones), `restrict-readonly` uses the default allowlist.
- `gate-commands` (PreToolUse, Bash/PowerShell): returns `ask` for commands matching `gated_commands`, so Claude Code shows its native prompt. The command is split on `&& || ; | &`, newlines, parentheses, braces, backticks and `$(`; env assignments, wrappers (`env`, `command`, `call`, `start`, `exec`, `sudo`, `corepack`, `npx`/`bunx`/`pnpx`, `pnpm dlx`/`yarn dlx`, `bash -c`/`sh -c`/`cmd /c`/`pwsh -c` with their inner string), executable paths and `.cmd/.exe/.ps1/.bat` are dropped; options between pattern words are skipped (`npm --registry X publish`); any npm/pnpm/yarn/bun command containing `publish` asks. Protection target: honest mistakes, not a hostile agent. Not detected: scripts or programs that publish internally (`node deploy.mjs`, make targets, CI wrappers), npm abbreviations (`npm pub`), commands fed to a shell via stdin, PowerShell backtick escapes, aliases/functions, encoded or downloaded commands. A literal `$(...)` inside single quotes may ask unnecessarily. Headless runs treat `ask` as deny [S3]. On an internal error `gate-commands` asks, `restrict-readonly` denies and `protect-checks` asks.
- `restrict-readonly` (PreToolUse, Bash/PowerShell): for the agents `research`, `architect`, `reviewer`, `release-ops`, `verifier` only (main session and builder are unaffected). It does not interpret shell; it fails closed on complexity. Allowed: ONE simple command or `|` pipes between simple commands, each a bare allowlisted name (no path, `./`, extension): read-only git (status/log/show/diff/rev-parse/ls-files/merge-base, `branch --list`, `worktree list`; no `-c`, `--exec-path`, `-C` outside the repo, `--output`, `--ext-diff`, `--textconv`), ls/dir/cat/type/Get-Content, head/tail, grep/rg/Select-String, find without `-exec*`/`-delete`/`-ok*`/`-fprint*`, wc, `echo`; `node` only with the exact absolute path of `run-verify.mjs` (verifier only) or `check-modules.mjs` (optionally `--json`); verifier and architect may also run a `commands` value from project.json, as the whole command, unchanged. Denied anywhere in the command: `$(` `${` backticks, backslashes (use forward slashes; exception: the exact plugin script path), `;` `&` `&&` `||`, any redirect `>` `>>` `<` `2>&1`, newlines (so no heredocs), `( ) { }`, `<(` `>(`, `::`, `[IO.`, here-strings, `iex`/`Invoke-Expression`/`-EncodedCommand`. The deny message shows the full command.
- `protect-checks` (PreToolUse, Edit/Write/MultiEdit/NotebookEdit): asks for confirmation (native Claude Code prompt) when the main session or another non-builder agent touches existing files under protected paths, check-config files or `.studio/**`, or a file in another git repository that has no `.studio/project.json` of its own (a repository set up for coding-claude is edited under its own rules without this prompt; a repository under the OS temp directory, such as a session scratchpad, is not asked either). A new file under `protected_paths` is not asked for any agent. It does not ask for a file under `protected_paths` whose exact path is listed in `approved_test_changes` of the task's `work/<task-id>/scope.json` (tests the owner approved changing at M1); the verifier still flags the change. The builder is denied on existing protected files and check-config files (manifests such as package.json ask), may add new test files, and is denied any write outside its own worktree (path resolved from the git toplevel of the file itself, so `..` and main-repo paths are caught). Shell writes by the builder bypass it: the verifier diff check is the backstop. With `.studio/modules.json`: an edit inside a `locked` module is denied for every agent including the main session; an edit outside the task scope (branch `cs/<task-id>` or `cs/<task-id>-<n>`, scope from `work/<task-id>/scope.json` of the main checkout) is denied for the builder and asked for others. `work/`, root `PLAN.md`, `plans/*.md` and `.studio/` are not scope-checked. `LESSONS.md` is denied for the builder and not scope-checked for others.
- `limit-delegations` (PreToolUse, Agent/Task): only when `work/run.json` exists. Appends each `coding-claude:*` delegation of the main session to `work/run.delegations` and denies the next one when the count has reached `delegation_ceiling`; denies when `work/run.json` cannot be parsed, when the ceiling is not a positive whole number or null, and when the count file cannot be read or written. Protection target: an honest Lead stuck in a loop, not a Lead that edits `work/run.json` to raise its own ceiling.
- `check-plan` (Stop, main session): a done item (`[x]`) in root `PLAN.md` or `plans/*.md` with `Kiểm bởi: verifier` must cite a run-verify report (`work/<task-id>/05-verify-<n>.json` or `.md`) that exists, says PASS or PASS-FLAGGED, and verified a HEAD in the current history; otherwise the turn is blocked once (the next stop is released, so it never loops). It also warns, without blocking, about builder worktrees under `.claude/worktrees/` and builder branches (`cs/<task-id>-<n>`, `worktree-agent-*`) that are merged into HEAD but not cleaned up. Protection target: an honest Lead that marks a gate done without a passing verify; a report file written by hand is not detected.
- Unattended runs (`"unattended": true` in `work/run.json`, or a `work/run.json` that cannot be parsed): every hook decision that would ask the owner becomes a denial that tells the Lead to add a waiting item to `PLAN.md` (a subagent: to report it to Lead) and continue, so nothing hangs on a prompt nobody sees; this includes the `ask` each hook returns on an internal error. Edits to manifests (`package.json`, `pyproject.toml`, `setup.cfg`) outside `protected_paths` pass with a note instead. Every hooked call (shell, edit, delegation) of a session that does not hold the run is denied. Prompts from the owner's own permission rules are not hook decisions and still wait for the owner.

Log: `${CLAUDE_PLUGIN_DATA}/logs/hooks.jsonl` (typically `~/.claude/plugins/data/coding-claude-<marketplace>/logs/hooks.jsonl`) [S2].

## Verifier (`scripts/run-verify.mjs`)

`node run-verify.mjs --base <sha> [--scope work/<task-id>/scope.json] [--expect-red <commit>]... [--out file.json] [--cwd dir]`. Also FAIL on a `rules` violation or a `fail_output` text. Red check: each `--expect-red` commit (a test-first commit: the first commit of a slice, or a small task's test commit) is checked out in a temporary worktree, `setup` and `commands.test` run there and must fail; tests that already pass are FAIL ("tests pass before the code that should make them pass"), a failing `setup` is FAIL; the worktree is always removed. Statuses: PASS, PASS-FLAGGED (exit 0; protected or check-config changes, `warn` dependency violations, or an `added_only` rule that could not be checked, need review), FAIL (also: a changed file outside `--scope` or inside a locked module; `block` dependency violations), INVALID (exit 1; HEAD or tracked files changed while commands ran), CONFIG-ERROR (exit 2: `--base` missing/invalid, base equals HEAD, no merge-base, unparseable project.json, an `--expect-red` commit missing or not an ancestor of HEAD, `--expect-red` without `commands.test`, or `commands`/`protected_paths`/`gated_commands`/`rules`/`fail_output`/`setup`/`autonomy` or `.studio/modules.json` changed since the merge-base, invalid modules.json or scope file, `--scope` without modules.json; nothing is executed). `work/`, root `PLAN.md` and `plans/*.md` are ignored in dirty checks and the task diff. Each command has a timeout (default 900 s, `timeouts` in project.json).

## Uninstall

```
claude plugin uninstall coding-claude@lyna --scope local
claude plugin marketplace remove lyna   # only if no other plugin uses it
```
`.studio/`, the CLAUDE.md block, and `work/` stay in the project; delete them by hand if wanted.

## Known limits

- Plugin settings cannot ship permission rules; push/rm/reset/clean gating and commit attribution come from the user's global settings [S2].
- Plugin agents ignore `permissionMode`, `hooks`, `mcpServers` [S4]. The `research`, `architect`, `reviewer`, `release-ops`, `verifier` agents keep `Bash`; their read-only behavior is enforced by the `restrict-readonly` hook allowlist (a safety net: when node is missing the call is blocked, and when the plugin is not loaded it does nothing) plus instructions. `spec` has no Bash.
- Builder worktrees (`isolation: worktree`) lose uncommitted work; builders must commit and Lead merges. A subagent worktree starts from the repository's default branch (on the remote; local HEAD when there is no remote) unless the setting `worktree.baseRef` is `"head"`, and can be removed right away when the subagent ends without changes [S5], so the builder creates its own branch at the recorded START sha. A fresh worktree has no dependencies or gitignored files: builders run `setup`, and only files listed in `.worktreeinclude` are copied in [S5]. Resuming a BLOCKED builder with `SendMessage` is documented but not yet tried in a live run. `${CLAUDE_PLUGIN_ROOT}` is substituted in skill and agent bodies but not in references read from disk or in shell commands [S2], so agents receive absolute script paths in the handoff.
- A user or project agent named `reviewer` would win over a bare name [S4]; always use the `coding-claude:` prefix.
- A hook that runs past its timeout or fails to run is cancelled; `hooks.json` sets `"onFailure": "block"` on every PreToolUse hook, so that tool call is blocked instead of going ahead [S3]. The Stop hook (`check-plan`) cannot use it: a failure there lets the turn end. Hooks normally finish in about 50 ms; timeouts seen in practice came from whole-machine stalls (several hooks cancelled in the same second, up to about 36 s), so `hooks.json` sets 60 s.
- Hooks cannot be relied on to block every shell write; deleting `.studio/` disables the hooks (the verifier diff still flags it and refuses changed commands).
- Interactive behavior of the `ask` prompt and `/reload-plugins` was verified from docs and headless runs only.
- Git repositories inside OneDrive can corrupt `.git` when synced from several machines.
- Cloud sessions do not load locally installed plugins [S2].
- Stacks without a typecheck: the skeleton holds signatures only through import tests and contract tests, so a shape mismatch shows up as a failing test, not a compile error.
- Contract tests catch only the port behavior someone wrote as a test; the reviewer's seam check covers the rest.
- A red check costs one `setup` per test-first commit (a full dependency install on most stacks). Lead finds those commits by the builder's `test: <ids> (red)` subject.
- Projects whose modules follow layers (one module per layer) lose parallel slices: a feature slice spans several modules, runs with one builder and one after another.
