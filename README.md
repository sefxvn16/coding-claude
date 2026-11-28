# coding-claude

Claude Code plugin that turns the main session into a Lead orchestrating seven specialist subagents (`research`, `spec`, `architect`, `builder`, `verifier`, `reviewer`, `release-ops`) with owner approval at four milestones (M1 brief, M2 design, M3 acceptance, M4 outward actions). It uses only Claude Code and its subagents: no other AI model, CLI or plugin is called.

License: [MIT](LICENSE) · Requirements: Claude Code 2.1.x, Node 20+, a git repo. No plugin dependencies.

## Install

```bash
claude plugin marketplace add sefxvn16/coding-claude
claude plugin install coding-claude@lyna --scope local
```

Run both from the project root, then run `/coding-claude:init` in the project.

## Documentation

Setup, configuration, hooks, the verifier, the quality gate and known limits: [coding-claude/README.md](coding-claude/README.md).
