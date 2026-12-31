// Run by the uninstaller, so Claude Code does not go on looking for a program that is gone.
import { removeFromClaudeCode } from './connect.js';
await removeFromClaudeCode();
