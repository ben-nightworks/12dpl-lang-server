/**
 * Registers the 12dPL Macro Assistant with MCP clients outside VS Code
 * (GitHub Copilot CLI, Claude Code, Claude Desktop) by editing their config
 * files. No `vscode` import, so the uninstall hook and the tests can use it.
 *
 * Every entry points at a small launcher script kept outside the versioned
 * extension folder (see `launcherSource`), so it keeps working after the
 * extension updates.
 */
import * as fs from 'fs';
import * as path from 'path';

export const SERVER_NAME = '12dpl-macro-assistant';
export const LAUNCHER_FILE_NAME = '12dpl-mcp-launcher.js';
export const EXTENSION_FOLDER_PREFIX = 'nightworks.12dpl-lang-server-';

export type McpClientId = 'copilotCli' | 'claudeCode' | 'claudeDesktop';

export interface McpClientTarget {
	id: McpClientId;
	label: string;
	configPath: string;
	/** Whether the client looks installed; nothing is written for a client that is not. */
	installed: boolean;
}

/** How the client starts the server. */
export interface ServerLaunch {
	command: string;
	args: string[];
	env: Record<string, string>;
}

type Env = Record<string, string | undefined>;

/**
 * Where each client keeps its user-level MCP config:
 * - Copilot CLI: `~/.copilot/mcp-config.json`, or `$COPILOT_HOME/mcp-config.json`.
 * - Claude Code: the user-scope `mcpServers` in `~/.claude.json`, or `$CLAUDE_CONFIG_DIR/.claude.json`.
 * - Claude Desktop: `claude_desktop_config.json` in its app-data folder.
 */
export function resolveClientTargets(
	env: Env,
	homeDir: string,
	platform: NodeJS.Platform,
	exists: (p: string) => boolean = fs.existsSync
): McpClientTarget[] {
	const copilotHome = env['COPILOT_HOME']?.trim() || path.join(homeDir, '.copilot');
	const claudeCodeConfig = path.join(env['CLAUDE_CONFIG_DIR']?.trim() || homeDir, '.claude.json');

	let desktopDir: string;
	if (platform === 'win32') {
		desktopDir = path.join(env['APPDATA']?.trim() || path.join(homeDir, 'AppData', 'Roaming'), 'Claude');
	} else if (platform === 'darwin') {
		desktopDir = path.join(homeDir, 'Library', 'Application Support', 'Claude');
	} else {
		desktopDir = path.join(env['XDG_CONFIG_HOME']?.trim() || path.join(homeDir, '.config'), 'Claude');
	}

	return [
		{ id: 'copilotCli', label: 'GitHub Copilot CLI', configPath: path.join(copilotHome, 'mcp-config.json'), installed: exists(copilotHome) },
		// Claude Code writes ~/.claude.json on its first run.
		{ id: 'claudeCode', label: 'Claude Code', configPath: claudeCodeConfig, installed: exists(claudeCodeConfig) },
		{ id: 'claudeDesktop', label: 'Claude Desktop', configPath: path.join(desktopDir, 'claude_desktop_config.json'), installed: exists(desktopDir) },
	];
}

/** The entry in the shape each client's config expects. */
export function clientEntry(id: McpClientId, launch: ServerLaunch): Record<string, unknown> {
	const base = { command: launch.command, args: [...launch.args], env: { ...launch.env } };
	switch (id) {
		case 'copilotCli':
			return { type: 'local', ...base, tools: ['*'] };
		case 'claudeCode':
			return { type: 'stdio', ...base };
		case 'claudeDesktop':
			return base;
	}
}

const extensionServerPattern = new RegExp(
	`${EXTENSION_FOLDER_PREFIX.replace(/\./g, '\\.')}[^/\\\\]+[/\\\\]server[/\\\\]out[/\\\\]mcpServer\\.js$`,
	'i'
);

/**
 * True when an existing entry was written by this extension: it runs our
 * launcher, or the server inside an installed copy of the extension (what
 * the "Copy MCP Server Configuration" command used to produce). Entries a
 * user wrote by hand, such as one pointing at a source checkout, are left alone.
 */
export function isOwnedEntry(entry: unknown): boolean {
	if (!entry || typeof entry !== 'object') return false;
	const args = (entry as { args?: unknown }).args;
	if (!Array.isArray(args)) return false;
	return args.some(a => typeof a === 'string'
		&& (path.basename(a.replace(/\\/g, '/')).toLowerCase() === LAUNCHER_FILE_NAME || extensionServerPattern.test(a)));
}

export type MergeAction = 'added' | 'updated' | 'unchanged' | 'removed' | 'absent' | 'foreign' | 'invalid';

export interface MergeResult {
	action: MergeAction;
	/** The new file content when it must be written. */
	text?: string;
	error?: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

function sameJson(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

function detectIndent(text: string): string | number {
	const match = /\n([ \t]+)"/.exec(text);
	return match?.[1] ?? 2;
}

/**
 * Sets (`desired`) or removes (`undefined`) our server in a client config's
 * `mcpServers`, touching nothing else. `text` is the current file content, or
 * undefined when the file does not exist. A file that is not a JSON object
 * is never rewritten.
 */
export function mergeServerEntry(text: string | undefined, desired: Record<string, unknown> | undefined): MergeResult {
	let root: Record<string, unknown> = {};
	if (text !== undefined && text.trim()) {
		let parsed: unknown;
		try {
			parsed = JSON.parse(text);
		} catch (err) {
			return { action: 'invalid', error: `not valid JSON (${err instanceof Error ? err.message : String(err)})` };
		}
		if (!isPlainObject(parsed)) return { action: 'invalid', error: 'the top level is not a JSON object' };
		root = parsed;
	}

	const existingServers = root['mcpServers'];
	if (existingServers !== undefined && !isPlainObject(existingServers)) {
		return { action: 'invalid', error: '"mcpServers" is not a JSON object' };
	}
	const servers: Record<string, unknown> = existingServers ?? {};
	const current = servers[SERVER_NAME];

	if (current !== undefined && !isOwnedEntry(current)) {
		return { action: 'foreign' };
	}

	let action: MergeAction;
	if (desired === undefined) {
		if (current === undefined) return { action: 'absent' };
		delete servers[SERVER_NAME];
		action = 'removed';
	} else {
		if (current !== undefined && sameJson(current, desired)) return { action: 'unchanged' };
		action = current === undefined ? 'added' : 'updated';
		servers[SERVER_NAME] = desired;
	}
	root['mcpServers'] = servers;

	const eol = text?.includes('\r\n') ? '\r\n' : '\n';
	let out = JSON.stringify(root, null, text ? detectIndent(text) : 2);
	if (eol !== '\n') out = out.replace(/\n/g, eol);
	if (text === undefined || /\r?\n$/.test(text)) out += eol;
	return { action, text: out };
}

export interface SyncResult {
	target: McpClientTarget;
	action: MergeAction | 'skipped' | 'failed';
	error?: string;
}

/**
 * Applies `mergeServerEntry` to a client's config file. Writes only when
 * something changes: the previous file goes to `<file>.12dpl-backup` first,
 * and the new one is written beside it and renamed into place.
 */
export async function syncClientConfig(target: McpClientTarget, desired: Record<string, unknown> | undefined): Promise<SyncResult> {
	// Nothing to add for a client that is not installed; an entry to remove is still removed.
	if (desired !== undefined && !target.installed) return { target, action: 'skipped' };

	let text: string | undefined;
	try {
		text = await fs.promises.readFile(target.configPath, 'utf8');
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
			return { target, action: 'failed', error: String(err) };
		}
		if (desired === undefined) return { target, action: 'absent' };
	}

	const merged = mergeServerEntry(text, desired);
	if (merged.text === undefined) {
		return merged.error === undefined ? { target, action: merged.action } : { target, action: merged.action, error: merged.error };
	}

	try {
		await fs.promises.mkdir(path.dirname(target.configPath), { recursive: true });
		if (text !== undefined) {
			await fs.promises.writeFile(`${target.configPath}.12dpl-backup`, text, 'utf8');
		}
		const temp = `${target.configPath}.12dpl-tmp`;
		await fs.promises.writeFile(temp, merged.text, 'utf8');
		try {
			await fs.promises.rename(temp, target.configPath);
		} catch {
			// The client may hold the file open (Windows refuses the rename then); write in place instead.
			await fs.promises.writeFile(target.configPath, merged.text, 'utf8');
			await fs.promises.rm(temp, { force: true });
		}
	} catch (err) {
		return { target, action: 'failed', error: String(err) };
	}
	return { target, action: merged.action };
}

/** The first `node` executable on PATH, as an absolute path. */
export function findNodeOnPath(env: Env, platform: NodeJS.Platform, exists: (p: string) => boolean = fs.existsSync): string | undefined {
	const pathValue = env['PATH'] ?? env['Path'] ?? '';
	const delimiter = platform === 'win32' ? ';' : ':';
	const name = platform === 'win32' ? 'node.exe' : 'node';
	const join = platform === 'win32' ? path.win32.join : path.posix.join;
	for (const dir of pathValue.split(delimiter)) {
		const trimmed = dir.trim().replace(/^"(.*)"$/, '$1');
		if (!trimmed) continue;
		const candidate = join(trimmed, name);
		if (exists(candidate)) return candidate;
	}
	return undefined;
}

/** Major version from `node --version` output (`v20.11.0` -> 20). */
export function parseNodeMajor(versionOutput: string): number | undefined {
	const match = /^v?(\d+)\./.exec(versionOutput.trim());
	return match ? Number(match[1]) : undefined;
}

/** The MCP SDK the server bundles needs Node 18 or later. */
export const MIN_NODE_MAJOR = 18;

/**
 * Source of the launcher script. It starts the newest installed copy of the
 * extension in `extensionsDir` (skipping copies VS Code has marked obsolete
 * after an update), falls back to `fallbackRoot`, and sets the server's
 * version from that copy's package.json.
 */
export function launcherSource(opts: { extensionsDir: string; fallbackRoot: string }): string {
	return `// Generated by the 12dPL Language VS Code extension; it is rewritten when the extension starts.
// Starts the newest installed copy of the 12dPL Macro Assistant MCP server, so MCP client
// configurations that point here keep working after the extension updates.
'use strict';
const fs = require('fs');
const path = require('path');
const extensionsDir = ${JSON.stringify(opts.extensionsDir)};
const prefix = ${JSON.stringify(EXTENSION_FOLDER_PREFIX)};
const fallbackRoot = ${JSON.stringify(opts.fallbackRoot)};
const serverFile = (root) => path.join(root, 'server', 'out', 'mcpServer.js');

function installedRoots() {
	let names = [];
	try { names = fs.readdirSync(extensionsDir); } catch (e) { return []; }
	let obsolete = {};
	try { obsolete = JSON.parse(fs.readFileSync(path.join(extensionsDir, '.obsolete'), 'utf8')) || {}; } catch (e) { /* none */ }
	return names
		.filter((n) => n.toLowerCase().startsWith(prefix) && !obsolete[n])
		.map((n) => ({ root: path.join(extensionsDir, n), m: /^(\\d+)\\.(\\d+)\\.(\\d+)/.exec(n.slice(prefix.length)) }))
		.filter((c) => c.m)
		.sort((a, b) => (b.m[1] - a.m[1]) || (b.m[2] - a.m[2]) || (b.m[3] - a.m[3]))
		.map((c) => c.root);
}

const root = installedRoots().concat([fallbackRoot]).find((r) => fs.existsSync(serverFile(r)));
if (!root) {
	process.stderr.write('12dPL Macro Assistant: the 12dPL Language extension is not installed in ' + extensionsDir
		+ '. Reinstall it, or remove "${SERVER_NAME}" from this MCP client configuration.\\n');
	process.exit(1);
}
if (!process.env.TWELVEDPL_MCP_VERSION) {
	try { process.env.TWELVEDPL_MCP_VERSION = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version; } catch (e) { /* keep the server default */ }
}
require(serverFile(root));
`;
}
