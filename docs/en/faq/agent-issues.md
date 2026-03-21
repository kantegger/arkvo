---
title: Agent Not Working
summary: Troubleshooting API Keys, adapter configuration, and more
---

## Agent heartbeat never runs

Check step by step:

1. **Is the Agent paused?** Check the Agent status — if it shows "Paused," click "Resume"
2. **Is the heartbeat enabled?** Go to Agent configuration and confirm the heartbeat is enabled with an interval greater than 0
3. **Are there tasks?** The Agent may be ready but have no pending tasks to execute
4. **Is the budget exhausted?** Check if the Agent's monthly spending has reached its cap

## Agent runs but shows errors

Go to the Agent detail page and check the run history. Common errors:

### Invalid API Key

Error message like "authentication failed" or "invalid API key."

**Solution:** Go to Agent configuration and re-enter the correct API Key. Use the "Test Environment" button to verify.

### Working directory doesn't exist

Error message like "directory not found" or "ENOENT."

**Solution:** Confirm the configured working directory path exists and Arkvo has access permissions.

### Model unavailable

Error message like "model not found" or "model unavailable."

**Solution:** Check that the model name in the adapter configuration is correct and that your API Key has access to that model.

## Agent runs but does nothing

Check the Agent's run logs:

- If the log shows "no tasks found," the Agent couldn't find any executable tasks. Try assigning it a task.
- If the log shows successful execution but the task didn't progress, the prompt configuration may need adjustment.

## Multiple Agents competing for the same task

This is normal concurrency control. Arkvo guarantees that only one Agent can claim the same task at a time. Other Agents receive a conflict notice and move on to other tasks.

## Agent keeps spending money but producing nothing

1. Check if the heartbeat interval is set too short (e.g., once per minute)
2. Review run logs to confirm the Agent isn't doing repetitive useless work
3. Consider reducing the heartbeat frequency or increasing the cooldown
4. Set a stricter budget cap
