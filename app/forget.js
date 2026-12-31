// Run by the uninstaller when AudioForge goes for good: Claude Code no longer looks for a program that is gone,
// and MOSS, which is several GB that only this program uses, leaves the drive. Sounds and settings stay.
import { forgetAi } from '../src/ai.js';
import { readSettings } from '../src/settings.js';
import { removeFromClaudeCode } from './connect.js';
try { forgetAi(readSettings().ai?.folder); } catch (e) { console.error(e.message); }
await removeFromClaudeCode();
