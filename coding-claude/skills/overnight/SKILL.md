---
name: overnight
description: Run a coding-claude task with nobody watching (overnight or while the owner is away) - Lead decides alone, sessions roll over to a fresh one when the context grows, a one-shot timer resumes the run after a usage limit or a dead session, a hook caps delegations, and the owner finds a morning report. Use for /coding-claude:overnight <task>, "run this overnight", "going to bed", "chạy xuyên đêm", or when a timer prompt says to resume an unattended run. Claude desktop app only.
argument-hint: "<task description> | resume"
---

# coding-claude: unattended run

You are the Lead. This skill wraps the `coding-claude` skill: that playbook does the work, this one keeps it running without the owner and stops it safely. Read `${CLAUDE_PLUGIN_ROOT}/skills/coding-claude/SKILL.md` section 9 first; everything there holds, with the session override on (M1 takes its defaults; structural decisions, M2 and the always-pause list wait for the owner).

Templates: `${CLAUDE_PLUGIN_ROOT}/skills/coding-claude/templates/resume.md` and `morning.md`.

## 0. What must be there
- `"autonomy": "strict"` in `.studio/project.json`: do not start; tell the owner that strict mode asks at every step and cannot run unattended.
- Tools of the desktop app: one that reports usage and context (name contains `get_usage`) and the ones that create, list and delete a scheduled task (names contain `create_scheduled_task`, `list_scheduled_tasks`, `delete_scheduled_task`). Load them if they are deferred. Without them the run cannot resume itself or roll over: say so in one line, still write `work/run.json` with `unattended` true, and run in this one session.
- Permission mode auto. In any mode that prompts, say so in one line and continue.
- The plugin folder must be readable from this project: read `${CLAUDE_PLUGIN_ROOT}/skills/coding-claude/worker.md` and run `node "${CLAUDE_PLUGIN_ROOT}/scripts/lessons.mjs" check`. If a hook denies either because the path is outside the repository, do not start: tell the owner the denied path and that it must be made readable for this project (in their file guard's configuration), because the verifier and every handoff need it.
- If a keep-awake tool exists, request it until the session is idle.
- Numbers come from `"unattended"` in `.studio/project.json` when set, else these defaults: `weekly_stop_percent` 95, `rollover_soft_tokens` 250000, `rollover_hard_tokens` 350000.
- A command that opens a permission prompt hangs the run until morning. Never issue `git push`, `git reset --hard` or `git clean`, nor any command that prompted earlier in this run. Discard work with `git restore`, `git stash` or by recreating a branch; remove throwaways under `.sandbox/` and finished worktrees as usual. What cannot be done without such a command becomes a waiting item.

## 1. State files
All of them, `PLAN.md` and `work/<task-id>/` included, live in the MAIN checkout: the folder that holds the repository's `.git` directory (the parent of `git rev-parse --path-format=absolute --git-common-dir`), never in a worktree. Work from that folder.
- `work/run.json`: you write it. `{"task": "<task-id>", "unattended": true, "delegation_ceiling": <whole number or null>}`. Write it as valid JSON every time: while it cannot be parsed the hooks deny every delegation and every decision that would ask.
- `work/run.beat`: the hooks write it on every shell, edit and delegation call of the session that holds the run. You never write it. Deleting it releases the run. A session that does not hold the run gets every such call denied with "another session is working on this unattended run".
- `work/run.delegations`: the hooks append one line per delegation and deny the next one when the count reaches `delegation_ceiling`. You never edit it.
- `work/<task-id>/resume.md`: the baton for the next session, one page, rewritten at every boundary.
- `work/<task-id>/morning.md`: the owner's report, written once when the run ends.
While `unattended` is true the hooks deny instead of asking; each such denial becomes a waiting item in `PLAN.md`.

## 2. Start (argument is a task)
1. Usage check: any weekly limit at or above `weekly_stop_percent`: do not start; tell the owner the numbers.
2. `work/run.json` exists with `unattended` true: run `git status`. Denied with "another session is working": change nothing and stop. Not denied: the earlier run is dead; if it was for another task, write its `morning.md` from its `resume.md` first.
3. Write `work/run.json` with `delegation_ceiling` null; delete `work/run.delegations` if it exists.
4. Set the safety timer (section 5).
5. Run the task with the `coding-claude` playbook. At its step 4 (small task: at intake) write the delegation ceiling it computes into `work/run.json`, counting the delegations already made.

## 3. Resume (argument is `resume`, or a timer woke you)
1. Read `work/run.json`. Missing, or `unattended` false: the run is over; stop without setting a timer.
2. Run `git status`. Denied with "another session is working": that session is alive. Set the safety timer (section 5) so the run is still covered if it dies later, then stop. Read nothing else.
3. Usage check. A weekly limit at or above `weekly_stop_percent`: end the run (section 6).
4. Read, in this order and nothing else: `PLAN.md`; `work/<task-id>/resume.md`; the brief `work/<task-id>/01-brief.md`; the handoff of the next slice if `resume.md` names one. No source code: reading code is the subagents' job. Read anything else only when a step needs it.
5. Set the safety timer, `git switch` to the branch `resume.md` names, and continue from its "Next step". Uncommitted changes on the task branch belong to the task: inspect them, never stash them. A builder worktree left half done: `builder-recovery.md`.

## 4. At every boundary
A boundary is: a slice merged, a milestone dossier written, a gate result recorded. There:
1. Rewrite `work/<task-id>/resume.md`.
2. Usage check. A weekly limit at or above `weekly_stop_percent`: end the run (section 6).
3. Context check. At or above `rollover_soft_tokens`: roll over (below). Below it: continue.

Also check the context each time a subagent returns. At or above `rollover_hard_tokens`: let the other running subagents return, save their reports, start no further delegation, rewrite `resume.md` and roll over.

Roll over, in this exact order: (1) prepare everything first: `resume.md` written, the time and the prompt for the next session worked out; (2) delete `work/run.beat` as your LAST shell call, because any later shell, edit or delegation call takes the run back; (3) create a one-shot scheduled task two minutes from now with the resume prompt of section 5, task id `cc-next-<task-id>-<MMDD-HHmm>`, with completion notices off (`notifyOnCompletion` false) so the finished run does not wake this session again. Do not use the app's tool that starts a session: the app refuses it on every turn the owner did not type, which is every turn of an unattended run after the first; (4) read the result: saved in Auto mode: end your turn. Any other mode: the next session would stop at a permission prompt until morning, so delete that task, continue in this session (your next call takes the run back) and note in `morning.md` that the run could not roll over and why. A new task always begins in a new session; never carry one task's session into the next.

## 5. Timers
Resume prompt, self-contained, with the absolute path of the main checkout and the task-id filled in:

```
Unattended coding-claude run. Project folder: <absolute path of the main checkout>. Work only in that folder.
Use the skill coding-claude:overnight with the argument: resume
If that skill is not available, read work/run.json, PLAN.md and work/<task-id>/resume.md in that folder and stop after reporting what you found.
```

Safety timer: a one-shot scheduled task at the reset time of the 5-hour limit plus 45 minutes (the usage tool gives the reset time; the margin lets the heartbeat of a session halted by the limit go stale). Task id `cc-resume-<task-id>-<reset time as MMDD-HHmm>`, completion notices off (`notifyOnCompletion` false); a refusal because that id exists means this window is already covered: go on. It covers a usage limit and a dead session, and each session that wakes re-arms it for the next window, so the chain ends only when the run ends. Never a repeating task.

A scheduled task runs in the permission mode it was saved in, and the result of creating it names that mode: Auto when this session is in Auto. A safety timer saved in any other mode stays (it still stops by itself when the run is over), and `morning.md` says that a resume after a usage limit may have waited at a permission prompt.

## 6. Ending the run
The run ends when: the M3 dossier is written; a small task is integrated locally; only waiting items are left; a dead end of section 9; a weekly limit reached `weekly_stop_percent`. Then:
1. Write `work/<task-id>/morning.md` from the template.
2. Set `"unattended": false` in `work/run.json` and delete `work/run.beat`, so the hooks ask the owner again.
3. Delete this run's timers that have not fired yet: list the scheduled tasks, and delete each enabled one whose id starts with `cc-resume-<task-id>-` or `cc-next-<task-id>-`. Write "Timers still set" in `morning.md` after this step; it names only the ones that could not be deleted.
4. Final message: the first lines of `morning.md`.

Never push, deploy, publish or send anything outward in an unattended run, and never delete anything outside `.sandbox/`, `work/`, this run's own worktrees and branches and its own timers, whatever the task says: those wait in `morning.md`.
