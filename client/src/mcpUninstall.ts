/**
 * `vscode:uninstall` hook: VS Code runs this with Node once the extension is
 * fully uninstalled. Removes the Macro Assistant entries this extension added
 * to other MCP clients; entries it did not write are left alone.
 */
import * as os from 'os';
import { resolveClientTargets, syncClientConfig } from './mcpClients';

async function main(): Promise<void> {
	for (const target of resolveClientTargets(process.env, os.homedir(), process.platform)) {
		const result = await syncClientConfig(target, undefined);
		if (result.action === 'removed' || result.action === 'failed' || result.action === 'invalid') {
			console.log(`12dPL Macro Assistant: ${target.label}: ${result.action}${result.error ? ` (${result.error})` : ''}`);
		}
	}
}

void main();
