/* --------------------------------------------------------------------------------------------
 * Copyright (c) Microsoft Corporation. All rights reserved.
 * Licensed under the MIT License. See License.txt in the project root for license information.
 * ------------------------------------------------------------------------------------------ */

import * as path from 'path';
import { ExtensionContext, workspace } from 'vscode';
import { registerCompileFeatures } from './compileFeature';
import { registerFormattingFeatures } from './formattingFeature';
import { registerMcpFeatures } from './mcpFeature';

import {
	LanguageClient,
	LanguageClientOptions,
	ServerOptions,
	TransportKind
} from 'vscode-languageclient/node';

let client: LanguageClient;
let clientStarted = false;

/** VS Code extension activation entrypoint. Registers LSP client and compile commands. */
export function activate(context: ExtensionContext) {

	// Register formatting features
	registerFormattingFeatures(context);

	// Register compile commands, status bar, and related UI
	registerCompileFeatures(context);

	// Register the macro assistant MCP server with VS Code chat
	registerMcpFeatures(context);

	// The server is implemented in node
	const serverModule = context.asAbsolutePath(
		path.join('server', 'out', 'server.js')
	);


	const debugOptions = { execArgv: ['--nolazy', '--inspect=6009'] };
	// If the extension is launched in debug mode then the debug server options are used
	// Otherwise the run options are used
	const serverOptions: ServerOptions = {
		run: { module: serverModule, transport: TransportKind.ipc },
		debug: {
			module: serverModule,
			transport: TransportKind.ipc,
			options: debugOptions
		}
	};

	// Options to control the language client
	const clientOptions: LanguageClientOptions = {
		// Register the server for plain text documents
		documentSelector: [{ scheme: 'file', language: '12dpl' }],
		synchronize: {
			// Notify the server about file changes to '.clientrc files contained in the workspace
			fileEvents: workspace.createFileSystemWatcher('**/.clientrc')
		}
	};

	// Create the language client. It starts with the first 12dPL document, because the
	// extension also activates at startup (to register the MCP server with other clients)
	// and a window without 12dPL files should not run the language server.
	client = new LanguageClient(
		'12dpl',
		'12d Programming Language Server',
		serverOptions,
		clientOptions
	);

	const startClient = () => {
		if (!clientStarted) {
			clientStarted = true;
			void client.start();
		}
	};
	if (workspace.textDocuments.some((doc) => doc.languageId === '12dpl')) {
		startClient();
	} else {
		const listener = workspace.onDidOpenTextDocument((doc) => {
			if (doc.languageId === '12dpl') {
				listener.dispose();
				startClient();
			}
		});
		context.subscriptions.push(listener);
	}
}

export function deactivate(): Thenable<void> | undefined {
	if (!client || !clientStarted) {
		return undefined;
	}
	return client.stop();
}
