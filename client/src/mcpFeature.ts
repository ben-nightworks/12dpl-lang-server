/* MCP server registration: offers the 12dPL Macro Assistant (server/out/mcpServer.js) to chat in VS Code,
   and registers it with MCP clients outside VS Code (see mcpClients.ts). */
import { execFile } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
	commands,
	ConfigurationTarget,
	env,
	EventEmitter,
	ExtensionContext,
	ExtensionMode,
	lm,
	McpStdioServerDefinition,
	OutputChannel,
	window,
	workspace,
} from 'vscode';
import {
	clientEntry,
	findNodeOnPath,
	LAUNCHER_FILE_NAME,
	launcherSource,
	McpClientId,
	MIN_NODE_MAJOR,
	parseNodeMajor,
	resolveClientTargets,
	SERVER_NAME,
	ServerLaunch,
	syncClientConfig,
	SyncResult,
} from './mcpClients';

const providerId = '12dpl.macroAssistant';
const serverLabel = '12dPL Macro Assistant';

/** Must match MCP_ENV in server/src/mcp/config.ts. */
const MCP_ENV = {
	version: 'TWELVEDPL_MCP_VERSION',
	workspaceFolder: 'TWELVEDPL_MCP_WORKSPACE_FOLDER',
	compilerPath: 'TWELVEDPL_MCP_COMPILER_PATH',
	includePaths: 'TWELVEDPL_MCP_INCLUDE_PATHS',
	knowledgePaths: 'TWELVEDPL_MCP_KNOWLEDGE_PATHS',
} as const;

/** The setting under `12dpl.mcp.clients` that turns registration with each client on or off. */
const CLIENT_SETTINGS: Record<McpClientId, string> = {
	copilotCli: 'mcp.clients.copilotCli',
	claudeCode: 'mcp.clients.claudeCode',
	claudeDesktop: 'mcp.clients.claudeDesktop',
};

function stringList(value: unknown): string[] {
	return (Array.isArray(value) ? value : []).map((v) => String(v).trim()).filter(Boolean);
}

/** The 12dpl.* settings the MCP server needs, as environment variables, for VS Code chat. */
function serverEnvironment(context: ExtensionContext): Record<string, string> {
	const config = workspace.getConfiguration('12dpl');
	return {
		[MCP_ENV.version]: String(context.extension.packageJSON.version ?? ''),
		[MCP_ENV.workspaceFolder]: workspace.workspaceFolders?.[0]?.uri.fsPath ?? '',
		[MCP_ENV.compilerPath]: String(config.get<string>('compiler.path') ?? '').trim(),
		[MCP_ENV.includePaths]: JSON.stringify(stringList(config.get('compiler.includePaths'))),
		[MCP_ENV.knowledgePaths]: JSON.stringify(stringList(config.get('mcp.knowledgePaths'))),
	};
}

/** A setting's user-level value (or its default): other clients' configs are per user, not per workspace. */
function userSetting<T>(key: string, fallback: T): T {
	const inspected = workspace.getConfiguration('12dpl').inspect<T>(key);
	return inspected?.globalValue ?? inspected?.defaultValue ?? fallback;
}

/**
 * Environment for other clients. No workspace folder (they run in their own
 * working directory) and no version (the launcher reads it from the installed
 * copy), so the entry does not change when the extension updates.
 */
function externalServerEnvironment(): Record<string, string> {
	const environment: Record<string, string> = {};
	const compilerPath = userSetting<string>('compiler.path', '').trim();
	const includePaths = stringList(userSetting<unknown>('compiler.includePaths', []));
	const knowledgePaths = stringList(userSetting<unknown>('mcp.knowledgePaths', []));
	if (compilerPath) environment[MCP_ENV.compilerPath] = compilerPath;
	if (includePaths.length) environment[MCP_ENV.includePaths] = JSON.stringify(includePaths);
	if (knowledgePaths.length) environment[MCP_ENV.knowledgePaths] = JSON.stringify(knowledgePaths);
	return environment;
}

function nodeMajor(executable: string): Promise<number | undefined> {
	return new Promise((resolve) => {
		execFile(executable, ['--version'], { timeout: 5000, windowsHide: true }, (err, stdout) => {
			resolve(err ? undefined : parseNodeMajor(String(stdout)));
		});
	});
}

/**
 * Node on PATH when it is recent enough; otherwise the editor's own runtime
 * run as Node. Plain Node is preferred because the editor's executable moves
 * when the editor is reinstalled elsewhere, which leaves other clients broken.
 */
async function serverRuntime(): Promise<{ command: string; env: Record<string, string> }> {
	const node = findNodeOnPath(process.env, process.platform);
	if (node) {
		const major = await nodeMajor(node);
		if (major !== undefined && major >= MIN_NODE_MAJOR) {
			return { command: node, env: {} };
		}
	}
	return { command: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } };
}

/** Writes the launcher into the extension's global storage, which survives updates. */
async function writeLauncher(context: ExtensionContext): Promise<string> {
	const storage = context.globalStorageUri.fsPath;
	const launcher = path.join(storage, LAUNCHER_FILE_NAME);
	const source = launcherSource({
		extensionsDir: path.dirname(context.extensionPath),
		fallbackRoot: context.extensionPath,
	});
	await fs.promises.mkdir(storage, { recursive: true });
	let current: string | undefined;
	try {
		current = await fs.promises.readFile(launcher, 'utf8');
	} catch {
		current = undefined;
	}
	if (current !== source) {
		await fs.promises.writeFile(launcher, source, 'utf8');
	}
	return launcher;
}

async function externalLaunch(context: ExtensionContext): Promise<ServerLaunch> {
	const launcher = await writeLauncher(context);
	const runtime = await serverRuntime();
	return { command: runtime.command, args: [launcher], env: { ...runtime.env, ...externalServerEnvironment() } };
}

function clientLabels(results: SyncResult[], actions: SyncResult['action'][]): string {
	return results.filter((r) => actions.includes(r.action)).map((r) => r.target.label).join(', ');
}

/**
 * Brings every client's config in line with the settings: our entry is added
 * or refreshed where registration is on, and removed where it is off or the
 * server is turned off. `announce` reports what changed in a notification.
 */
async function syncExternalClients(context: ExtensionContext, output: OutputChannel, announce: boolean): Promise<SyncResult[]> {
	const enabled = userSetting<boolean>('mcp.enabled', true);
	const targets = resolveClientTargets(process.env, os.homedir(), process.platform);
	const launch = enabled && targets.some((t) => t.installed && userSetting<boolean>(CLIENT_SETTINGS[t.id], true))
		? await externalLaunch(context)
		: undefined;

	const results: SyncResult[] = [];
	for (const target of targets) {
		const wanted = enabled && launch !== undefined && userSetting<boolean>(CLIENT_SETTINGS[target.id], true);
		const result = await syncClientConfig(target, wanted && launch ? clientEntry(target.id, launch) : undefined);
		results.push(result);
		const detail = result.error ? ` (${result.error})` : '';
		output.appendLine(`[${new Date().toISOString()}] ${target.label}: ${result.action} -- ${target.configPath}${detail}`);
	}

	if (announce) {
		const added = clientLabels(results, ['added', 'updated']);
		const removed = clientLabels(results, ['removed']);
		const problems = clientLabels(results, ['invalid', 'failed']);
		if (added) {
			void window.showInformationMessage(`${serverLabel} registered with ${added}. Restart them to load it.`);
		}
		if (removed) {
			void window.showInformationMessage(`${serverLabel} removed from ${removed}.`);
		}
		if (problems) {
			void window.showWarningMessage(`Could not update the MCP configuration of ${problems}. See the "${serverLabel}" output for details.`, 'Show Output')
				.then((choice) => { if (choice) output.show(); });
		}
	}
	return results;
}

export function registerMcpFeatures(context: ExtensionContext) {
	const serverModule = context.asAbsolutePath(path.join('server', 'out', 'mcpServer.js'));
	const output = window.createOutputChannel(serverLabel);
	context.subscriptions.push(output);

	// Serialise syncs so two config changes in a row cannot write a file at the same time.
	let pending: Promise<unknown> = Promise.resolve();
	const runSync = (announce: boolean) => {
		const next = pending.then(() => syncExternalClients(context, output, announce)).catch((err) => {
			output.appendLine(`[${new Date().toISOString()}] sync failed: ${String(err)}`);
			return [] as SyncResult[];
		});
		pending = next;
		return next;
	};

	// Registering with other clients points them at this installed copy, so it is not
	// done automatically from a development or test host.
	const autoSync = context.extensionMode === ExtensionMode.Production;
	if (autoSync) {
		void runSync(true);
	}

	context.subscriptions.push(
		commands.registerCommand('12dpl.registerMcpServer', async () => {
			const results = await runSync(false);
			output.show(true);
			const registered = clientLabels(results, ['added', 'updated', 'unchanged']);
			const skipped = clientLabels(results, ['foreign']);
			const parts = [
				registered ? `Registered with ${registered}.` : 'No MCP client was registered (none installed, or registration is turned off).',
				skipped ? `Left the existing "${SERVER_NAME}" entry in ${skipped} alone; it was not added by this extension.` : '',
			];
			void window.showInformationMessage(parts.filter(Boolean).join(' '));
		}),
		commands.registerCommand('12dpl.toggleMcpServer', async () => {
			const enabled = userSetting<boolean>('mcp.enabled', true);
			await workspace.getConfiguration('12dpl').update('mcp.enabled', !enabled, ConfigurationTarget.Global);
			void window.showInformationMessage(`${serverLabel} turned ${enabled ? 'off' : 'on'}.`);
		}),
		// For MCP clients this extension does not register itself.
		commands.registerCommand('12dpl.copyMcpServerConfig', async () => {
			const launch = await externalLaunch(context);
			const config = { mcpServers: { [SERVER_NAME]: { type: 'stdio', ...launch } } };
			await env.clipboard.writeText(JSON.stringify(config, null, 2));
			void window.showInformationMessage(`Copied the ${serverLabel} MCP server configuration. It keeps working after the extension updates.`);
		})
	);

	const definitionsChanged = new EventEmitter<void>();
	context.subscriptions.push(definitionsChanged);
	context.subscriptions.push(
		workspace.onDidChangeConfiguration((e) => {
			if (e.affectsConfiguration('12dpl.mcp') || e.affectsConfiguration('12dpl.compiler')) {
				definitionsChanged.fire();
				if (autoSync) {
					void runSync(true);
				}
			}
		})
	);

	// Editors older than VS Code 1.101 have no MCP API; the language features still work.
	if (typeof lm?.registerMcpServerDefinitionProvider !== 'function') {
		return;
	}

	context.subscriptions.push(
		lm.registerMcpServerDefinitionProvider(providerId, {
			onDidChangeMcpServerDefinitions: definitionsChanged.event,
			provideMcpServerDefinitions: () => {
				if (!workspace.getConfiguration('12dpl').get<boolean>('mcp.enabled', true)) {
					return [];
				}
				const environment = serverEnvironment(context);
				const definition = new McpStdioServerDefinition(
					serverLabel,
					process.execPath,
					[serverModule],
					{ ELECTRON_RUN_AS_NODE: '1', ...environment },
					environment[MCP_ENV.version]
				);
				const workspaceFolder = workspace.workspaceFolders?.[0];
				if (workspaceFolder) {
					definition.cwd = workspaceFolder.uri;
				}
				return [definition];
			},
		})
	);
}
