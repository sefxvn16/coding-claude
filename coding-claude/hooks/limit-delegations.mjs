import { preToolUse, runHook } from '../scripts/lib/config.mjs';
import { delegationCount, recordDelegation } from '../scripts/lib/run.mjs';

const deny = (reason) => preToolUse({ permissionDecision: 'deny', permissionDecisionReason: reason });
const counted = (input) => {
  const type = input.tool_input?.subagent_type;
  return typeof type === 'string' && type.startsWith('coding-claude:') && !input.agent_type;
};

runHook('limit-delegations', (input, { run: state }) => {
  if (!state || !counted(input)) return null;
  if (state.broken) {
    return deny('coding-claude: work/run.json cannot be parsed, so the delegation ceiling cannot be checked. Fix the file (or delete it when no unattended run is in progress), then delegate again.');
  }
  const ceiling = state.run.delegation_ceiling;
  const unset = ceiling === null || ceiling === undefined;
  if (!unset && !(Number.isInteger(ceiling) && ceiling > 0)) {
    return deny('coding-claude: "delegation_ceiling" in work/run.json must be a positive whole number or null. Fix it, then delegate again.');
  }
  const used = delegationCount(state);
  if (!unset && used >= ceiling) {
    return deny(`coding-claude: delegation ceiling reached (${used} of ${ceiling}, work/run.json). This is a dead end (SKILL.md section 9, Loop limits): write the report with what failed and the options, then stop. Only the owner raises the ceiling.`);
  }
  recordDelegation(state, input.tool_input.subagent_type, input.tool_input?.description);
  return preToolUse({ additionalContext: `coding-claude: delegation ${used + 1}${unset ? ' (no ceiling set in work/run.json yet)' : ` of ${ceiling}`}.` });
}, (input, err, { run: state } = {}) => (state && counted(input)
  ? deny(`coding-claude: the delegation could not be counted (${err?.code || err?.message || 'error'} on work/run.delegations). Try once more; if it fails again, stop and report it.`)
  : null));
