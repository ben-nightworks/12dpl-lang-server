/**
 * Tests for registering the 12dPL Macro Assistant with MCP clients outside
 * VS Code (client/src/mcpClients.ts): config locations, entry shapes, safe
 * merging into existing configs, and the launcher that survives updates.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { afterEach, describe, expect, test } from 'bun:test';
import {
	clientEntry,
	findNodeOnPath,
	isOwnedEntry,
	LAUNCHER_FILE_NAME,
	launcherSource,
	mergeServerEntry,
	parseNodeMajor,
	resolveClientTargets,
	SERVER_NAME,
	syncClientConfig,
	type McpClientTarget,
	type ServerLaunch,
} from '../client/src/mcpClients';

const tempDirs: string[] = [];
function tempDir(prefix: string): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), `12dpl-clients-${prefix}-`));
	tempDirs.push(dir);
	return dir;
}
afterEach(() => {
	for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const launch: ServerLaunch = {
	command: 'C:\\Program Files\\nodejs\\node.exe',
	args: [`C:\\Users\\me\\AppData\\Roaming\\Code\\User\\globalStorage\\nightworks.12dpl-lang-server\\${LAUNCHER_FILE_NAME}`],
	env: { TWELVEDPL_MCP_KNOWLEDGE_PATHS: '["D:/macros"]' },
};

describe('resolveClientTargets', () => {
	test('uses the default per-user locations on Windows', () => {
		const home = 'C:\\Users\\me';
		const targets = resolveClientTargets({ APPDATA: 'C:\\Users\\me\\AppData\\Roaming' }, home, 'win32', () => false);
		expect(targets.map(t => [t.id, t.configPath])).toEqual([
			['copilotCli', path.join(home, '.copilot', 'mcp-config.json')],
			['claudeCode', path.join(home, '.claude.json')],
			['claudeDesktop', path.join('C:\\Users\\me\\AppData\\Roaming', 'Claude', 'claude_desktop_config.json')],
		]);
		expect(targets.every(t => !t.installed)).toBe(true);
	});

	test('honours COPILOT_HOME and CLAUDE_CONFIG_DIR', () => {
		const targets = resolveClientTargets({ COPILOT_HOME: '/cfg/copilot', CLAUDE_CONFIG_DIR: '/cfg/claude' }, '/home/me', 'linux', () => false);
		expect(targets[0]?.configPath).toBe(path.join('/cfg/copilot', 'mcp-config.json'));
		expect(targets[1]?.configPath).toBe(path.join('/cfg/claude', '.claude.json'));
		expect(targets[2]?.configPath).toBe(path.join('/home/me', '.config', 'Claude', 'claude_desktop_config.json'));
	});

	test('uses Application Support for Claude Desktop on macOS', () => {
		const targets = resolveClientTargets({}, '/Users/me', 'darwin', () => false);
		expect(targets[2]?.configPath).toBe(path.join('/Users/me', 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'));
	});

	test('a client counts as installed when its config folder or file exists', () => {
		const home = '/home/me';
		const present = new Set([path.join(home, '.copilot'), path.join(home, '.claude.json')]);
		const targets = resolveClientTargets({}, home, 'linux', p => present.has(p));
		expect(targets.map(t => t.installed)).toEqual([true, true, false]);
	});
});

describe('clientEntry', () => {
	test('matches each client config format', () => {
		const base = { command: launch.command, args: launch.args, env: launch.env };
		expect(clientEntry('copilotCli', launch)).toEqual({ type: 'local', ...base, tools: ['*'] });
		expect(clientEntry('claudeCode', launch)).toEqual({ type: 'stdio', ...base });
		expect(clientEntry('claudeDesktop', launch)).toEqual(base);
	});
});

describe('isOwnedEntry', () => {
	test('recognises the launcher and the old copied configuration', () => {
		expect(isOwnedEntry(clientEntry('copilotCli', launch))).toBe(true);
		expect(isOwnedEntry({ command: 'node', args: ['/home/me/.config/Code/User/globalStorage/x/' + LAUNCHER_FILE_NAME] })).toBe(true);
		expect(isOwnedEntry({ command: 'Code.exe', args: ['c:\\Users\\me\\.vscode\\extensions\\nightworks.12dpl-lang-server-1.7.0\\server\\out\\mcpServer.js'] })).toBe(true);
		expect(isOwnedEntry({ command: 'code', args: ['/home/me/.vscode/extensions/nightworks.12dpl-lang-server-1.6.5/server/out/mcpServer.js'] })).toBe(true);
	});

	test('leaves hand-written entries alone, such as one running a source checkout', () => {
		expect(isOwnedEntry({ command: 'node', args: ['D:/src/12dpl-lang-server/server/out/mcpServer.js'] })).toBe(false);
		expect(isOwnedEntry({ command: 'node' })).toBe(false);
		expect(isOwnedEntry('node')).toBe(false);
		expect(isOwnedEntry(undefined)).toBe(false);
	});
});

describe('mergeServerEntry', () => {
	const entry = clientEntry('copilotCli', launch);
	const servers = (text: string | undefined) => JSON.parse(text ?? '{}').mcpServers;

	test('creates a config when the file does not exist', () => {
		const result = mergeServerEntry(undefined, entry);
		expect(result.action).toBe('added');
		expect(servers(result.text)).toEqual({ [SERVER_NAME]: entry });
		expect(result.text?.endsWith('\n')).toBe(true);
	});

	test('adds beside other servers and keeps every other key', () => {
		const existing = JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' } } }, null, 4);
		const result = mergeServerEntry(existing, entry);
		expect(result.action).toBe('added');
		const parsed = JSON.parse(result.text ?? '');
		expect(parsed.theme).toBe('dark');
		expect(parsed.mcpServers.other).toEqual({ command: 'x' });
		expect(parsed.mcpServers[SERVER_NAME]).toEqual(entry);
		expect(result.text).toContain('\n    "theme"');
	});

	test('does not rewrite an entry that is already current', () => {
		const existing = JSON.stringify({ mcpServers: { [SERVER_NAME]: entry } });
		expect(mergeServerEntry(existing, entry)).toEqual({ action: 'unchanged' });
	});

	test('refreshes an entry it wrote before', () => {
		const stale = { command: 'C:/old/Code.exe', args: ['C:/x/.vscode/extensions/nightworks.12dpl-lang-server-1.6.0/server/out/mcpServer.js'] };
		const result = mergeServerEntry(JSON.stringify({ mcpServers: { [SERVER_NAME]: stale } }), entry);
		expect(result.action).toBe('updated');
		expect(servers(result.text)[SERVER_NAME]).toEqual(entry);
	});

	test('never replaces or removes an entry it did not write', () => {
		const mine = { command: 'node', args: ['D:/src/12dpl-lang-server/server/out/mcpServer.js'] };
		const existing = JSON.stringify({ mcpServers: { [SERVER_NAME]: mine } });
		expect(mergeServerEntry(existing, entry)).toEqual({ action: 'foreign' });
		expect(mergeServerEntry(existing, undefined)).toEqual({ action: 'foreign' });
	});

	test('removes its entry and keeps the rest', () => {
		const existing = JSON.stringify({ mcpServers: { other: { command: 'x' }, [SERVER_NAME]: entry } });
		const result = mergeServerEntry(existing, undefined);
		expect(result.action).toBe('removed');
		expect(servers(result.text)).toEqual({ other: { command: 'x' } });
	});

	test('reports nothing to remove when the entry is absent', () => {
		expect(mergeServerEntry('{"mcpServers":{}}', undefined)).toEqual({ action: 'absent' });
		expect(mergeServerEntry('{}', undefined)).toEqual({ action: 'absent' });
	});

	test('refuses to rewrite a file that is not a JSON object', () => {
		for (const text of ['{ "mcpServers": ', '[]', '{"mcpServers": []}']) {
			const result = mergeServerEntry(text, entry);
			expect(result.action).toBe('invalid');
			expect(result.text).toBeUndefined();
			expect(result.error).toBeTruthy();
		}
	});

	test('keeps CRLF line endings and the absence of a final newline', () => {
		const crlf = mergeServerEntry('{\r\n  "a": 1\r\n}\r\n', entry).text ?? '';
		expect(crlf.replace(/\r\n/g, '')).not.toContain('\n');
		expect(crlf.endsWith('\r\n')).toBe(true);
		const bare = mergeServerEntry('{"a":1}', entry).text ?? '';
		expect(bare.endsWith('}')).toBe(true);
	});
});

describe('syncClientConfig', () => {
	function target(dir: string, installed: boolean): McpClientTarget {
		return { id: 'copilotCli', label: 'Copilot', configPath: path.join(dir, 'sub', 'mcp-config.json'), installed };
	}
	const entry = clientEntry('copilotCli', launch);

	test('writes nothing for a client that is not installed', async () => {
		const dir = tempDir('skip');
		const result = await syncClientConfig(target(dir, false), entry);
		expect(result.action).toBe('skipped');
		expect(fs.existsSync(path.join(dir, 'sub'))).toBe(false);
	});

	test('writes the entry, backs up the previous file, and leaves no temp file', async () => {
		const dir = tempDir('write');
		const t = target(dir, true);
		fs.mkdirSync(path.dirname(t.configPath), { recursive: true });
		const before = JSON.stringify({ mcpServers: { other: { command: 'x' } } });
		fs.writeFileSync(t.configPath, before);

		expect((await syncClientConfig(t, entry)).action).toBe('added');
		expect(JSON.parse(fs.readFileSync(t.configPath, 'utf8')).mcpServers[SERVER_NAME]).toEqual(entry);
		expect(fs.readFileSync(`${t.configPath}.12dpl-backup`, 'utf8')).toBe(before);
		expect(fs.existsSync(`${t.configPath}.12dpl-tmp`)).toBe(false);

		expect((await syncClientConfig(t, entry)).action).toBe('unchanged');
		expect((await syncClientConfig(t, undefined)).action).toBe('removed');
		expect(JSON.parse(fs.readFileSync(t.configPath, 'utf8')).mcpServers).toEqual({ other: { command: 'x' } });
	});

	test('removing from a missing file changes nothing', async () => {
		const dir = tempDir('absent');
		expect((await syncClientConfig(target(dir, true), undefined)).action).toBe('absent');
		expect(fs.existsSync(path.join(dir, 'sub'))).toBe(false);
	});

	test('leaves an unreadable config untouched', async () => {
		const dir = tempDir('invalid');
		const t = target(dir, true);
		fs.mkdirSync(path.dirname(t.configPath), { recursive: true });
		fs.writeFileSync(t.configPath, '{ broken');
		const result = await syncClientConfig(t, entry);
		expect(result.action).toBe('invalid');
		expect(fs.readFileSync(t.configPath, 'utf8')).toBe('{ broken');
		expect(fs.existsSync(`${t.configPath}.12dpl-backup`)).toBe(false);
	});
});

describe('node runtime detection', () => {
	test('finds node.exe on a Windows PATH, quoted entries included', () => {
		const exists = (p: string) => p === 'C:\\Program Files\\nodejs\\node.exe';
		expect(findNodeOnPath({ Path: 'C:\\Windows;"C:\\Program Files\\nodejs";' }, 'win32', exists)).toBe('C:\\Program Files\\nodejs\\node.exe');
	});

	test('finds node on a POSIX PATH and reports none when absent', () => {
		expect(findNodeOnPath({ PATH: '/usr/bin:/usr/local/bin' }, 'linux', p => p === '/usr/local/bin/node')).toBe('/usr/local/bin/node');
		expect(findNodeOnPath({ PATH: '/usr/bin' }, 'linux', () => false)).toBeUndefined();
		expect(findNodeOnPath({}, 'linux', () => true)).toBeUndefined();
	});

	test('parses the major version from node --version', () => {
		expect(parseNodeMajor('v24.22.1\n')).toBe(24);
		expect(parseNodeMajor('18.0.0')).toBe(18);
		expect(parseNodeMajor('not node')).toBeUndefined();
	});
});

describe('launcher', () => {
	/** A fake installed copy whose server prints the version and its own folder. */
	function fakeCopy(root: string, version: string): string {
		fs.mkdirSync(path.join(root, 'server', 'out'), { recursive: true });
		fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version }));
		fs.writeFileSync(path.join(root, 'server', 'out', 'mcpServer.js'),
			'process.stdout.write(process.env.TWELVEDPL_MCP_VERSION + "|" + require("path").basename(require("path").resolve(__dirname, "..", "..")));');
		return root;
	}

	function runLauncher(extensionsDir: string, fallbackRoot: string) {
		const launcher = path.join(tempDir('launcher'), LAUNCHER_FILE_NAME);
		fs.writeFileSync(launcher, launcherSource({ extensionsDir, fallbackRoot }));
		const env = { ...process.env };
		delete env['TWELVEDPL_MCP_VERSION'];
		return spawnSync(process.execPath, [launcher], { encoding: 'utf8', env });
	}

	test('starts the newest installed copy, comparing versions numerically', () => {
		const exts = tempDir('exts');
		fakeCopy(path.join(exts, 'nightworks.12dpl-lang-server-1.9.0'), '1.9.0');
		fakeCopy(path.join(exts, 'nightworks.12dpl-lang-server-1.10.0'), '1.10.0');
		fakeCopy(path.join(exts, 'nightworks.12dpl-lang-server-1.6.0'), '1.6.0');
		fakeCopy(path.join(exts, 'someone.else-9.0.0'), '9.0.0');
		const result = runLauncher(exts, path.join(exts, 'nightworks.12dpl-lang-server-1.6.0'));
		expect(result.stdout).toBe('1.10.0|nightworks.12dpl-lang-server-1.10.0');
	});

	test('skips copies VS Code marked obsolete after an update', () => {
		const exts = tempDir('obsolete');
		fakeCopy(path.join(exts, 'nightworks.12dpl-lang-server-1.8.0'), '1.8.0');
		fakeCopy(path.join(exts, 'nightworks.12dpl-lang-server-1.7.0'), '1.7.0');
		fs.writeFileSync(path.join(exts, '.obsolete'), JSON.stringify({ 'nightworks.12dpl-lang-server-1.8.0': true }));
		expect(runLauncher(exts, '').stdout).toBe('1.7.0|nightworks.12dpl-lang-server-1.7.0');
	});

	test('falls back to the copy that wrote it, such as a development checkout', () => {
		const exts = tempDir('none');
		const checkout = fakeCopy(path.join(tempDir('checkout'), '12dpl-lang-server'), '1.8.0-dev');
		expect(runLauncher(exts, checkout).stdout).toBe('1.8.0-dev|12dpl-lang-server');
	});

	test('exits with a clear message when the extension is gone', () => {
		const exts = tempDir('gone');
		const result = runLauncher(path.join(exts, 'missing'), path.join(exts, 'missing-too'));
		expect(result.status).toBe(1);
		expect(result.stdout).toBe('');
		expect(result.stderr).toContain('not installed');
		expect(result.stderr).toContain(SERVER_NAME);
	});
});
