/* --------------------------------------------------------------------------------------------
 * Copyright (c) Microsoft Corporation. All rights reserved.
 * Licensed under the MIT License. See License.txt in the project root for license information.
 * ------------------------------------------------------------------------------------------ */

/**
 * 12dPL language server entrypoint.
 *
 * Constructs the service layer and wires LSP lifecycle events.
 * Feature logic lives in providers/ and services/.
 */
import {
	createConnection,
	TextDocuments,
	ProposedFeatures,
	InitializeParams,
	DidChangeConfigurationNotification,
	TextDocumentSyncKind,
	InitializeResult
} from 'vscode-languageserver/node';

import {
	TextDocument
} from 'vscode-languageserver-textdocument';

import { fileUriToFsPath, resolvePathVariables } from './services/includeUtils';
import { DocumentService } from './services/documentService';
import { PrototypeService } from './services/prototypeService';
import { IncludeService } from './services/includeService';
import { DiagnosticService } from './services/diagnosticService';
import { SymbolResolver } from './services/symbolResolver';
import { registerCompletionProvider } from './providers/completionProvider';
import { registerDefinitionProvider } from './providers/definitionProvider';
import { registerHoverProvider } from './providers/hoverProvider';
import { registerFormattingProvider } from './providers/formattingProvider';
import { registerValidationProvider } from './providers/validationProvider';
import { registerDocumentSymbolProvider } from './providers/documentSymbolProvider';
import { registerRenameProvider } from './providers/renameProvider';
import { registerSignatureHelpProvider } from './providers/signatureHelpProvider';
import { registerSemanticHighlightProvider, semanticHighlightLegend } from './providers/semanticHighlightProvider';

// Create a connection for the server, using Node's IPC as a transport.
const connection = createConnection(ProposedFeatures.all);

// Create a simple text document manager.
const documents: TextDocuments<TextDocument> = new TextDocuments(TextDocument);

// ─── Construct services in dependency order ─────────────────────────────────

const documentService = new DocumentService(documents);
const prototypeService = new PrototypeService();

// Include dirs resolver: fetches workspace configuration for each document.
async function getIncludeDirs(uri: string): Promise<string[]> {
	let includeDirs: string[] = [];
	try {
		const cfg: any = await connection.workspace.getConfiguration({ scopeUri: uri, section: '12dpl' });
		includeDirs = (cfg?.compiler?.includePaths ?? []) as string[];
		includeDirs = includeDirs.map((p: string) => String(p).trim()).filter(Boolean);

		const docFsPath = fileUriToFsPath(uri);
		const workspaceFolders = await connection.workspace.getWorkspaceFolders();
		let workspaceFolderPath: string | undefined;

		if (workspaceFolders && workspaceFolders.length > 0) {
			const matchingFolder = workspaceFolders.find(wf => uri.startsWith(wf.uri));
			if (matchingFolder) {
				workspaceFolderPath = matchingFolder.uri.startsWith('file://')
					? fileUriToFsPath(matchingFolder.uri) ?? undefined
					: matchingFolder.uri;
			}
			const firstFolder = workspaceFolders[0];
			if (!workspaceFolderPath && firstFolder) {
				const folderUri = firstFolder.uri;
				workspaceFolderPath = folderUri.startsWith('file://')
					? fileUriToFsPath(folderUri) ?? undefined
					: folderUri;
			}
		}

		includeDirs = includeDirs.map((p: string) => resolvePathVariables(p, {
			...(workspaceFolderPath !== undefined ? { workspaceFolderPath } : {}),
			...(docFsPath != null ? { fileFsPath: docFsPath } : {}),
			cwd: process.cwd()
		}));
	} catch {
		includeDirs = [];
	}
	return includeDirs;
}

const includeService = new IncludeService(documentService, documents, getIncludeDirs);
const diagnosticService = new DiagnosticService(
    documentService,
    includeService,
    prototypeService,

    // Read the setting for the specific document being validated.
    async (uri: string): Promise<boolean> => {
        const config: any = await connection.workspace.getConfiguration({
            scopeUri: uri,
            section: '12dpl'
        });

        // Only disable the reminder when the setting is explicitly false.
        // If the setting is missing, use true as the default.
        return config?.diagnostics?.dynamicArrayNullReminder !== false;
    }
);
const symbolResolver = new SymbolResolver(documentService, includeService, prototypeService);

// ─── Capability negotiation ─────────────────────────────────────────────────

let hasConfigurationCapability = false;
let hasWorkspaceFolderCapability = false;

connection.onInitialize((params: InitializeParams) => {
	const capabilities = params.capabilities;

	hasConfigurationCapability = !!(
		capabilities.workspace && !!capabilities.workspace.configuration
	);
	hasWorkspaceFolderCapability = !!(
		capabilities.workspace && !!capabilities.workspace.workspaceFolders
	);

	const result: InitializeResult = {
		capabilities: {
			textDocumentSync: TextDocumentSyncKind.Full,
			completionProvider: {
				resolveProvider: true,
				triggerCharacters: ['"', "'", '<']
			},
			signatureHelpProvider: {
				triggerCharacters: ['(', ','],
				retriggerCharacters: [',']
			},
			hoverProvider: true,
			definitionProvider: true,
			documentFormattingProvider: true,
			documentSymbolProvider: true,
			renameProvider: { prepareProvider: true },
			semanticTokensProvider: {
				legend: semanticHighlightLegend,
				full: true,
				range: false,
			}
		}
	};
	if (hasWorkspaceFolderCapability) {
		result.capabilities.workspace = {
			workspaceFolders: {
				supported: true
			}
		};
	}
	return result;
});

connection.onInitialized(() => {
	if (hasConfigurationCapability) {
		connection.client.register(DidChangeConfigurationNotification.type, undefined);
	}
	if (hasWorkspaceFolderCapability) {
		connection.workspace.onDidChangeWorkspaceFolders((_event) => {
			connection.console.log('Workspace folder change event received.');
		});
	}
});

// ─── Settings ───────────────────────────────────────────────────────────────

interface ServerSettings {
	maxNumberOfProblems: number;
}

const documentSettings: Map<string, Thenable<ServerSettings>> = new Map();

connection.onDidChangeConfiguration(() => {
	if (hasConfigurationCapability) {
		documentSettings.clear();
	}
});

// ─── Document lifecycle ─────────────────────────────────────────────────────

documents.onDidClose(e => {
	documentSettings.delete(e.document.uri);
	documentService.clear(e.document.uri);
	includeService.invalidate(e.document.uri);
});

documents.onDidChangeContent(change => {
	const doc = change.document;
	documentService.update(doc.uri, doc.version, doc.getText());
	includeService.invalidate(doc.uri);
});

// ─── Register providers ─────────────────────────────────────────────────────

registerCompletionProvider({ connection, documents, documentService, includeService, prototypeService, symbolResolver });
registerDefinitionProvider({ connection, documents, symbolResolver });
registerHoverProvider({ connection, documents, symbolResolver, prototypeService });
registerSignatureHelpProvider({ connection, documents, documentService, includeService, prototypeService });
registerFormattingProvider({ connection, documents });
registerRenameProvider({ connection, documents, documentService, symbolResolver });
registerValidationProvider({ connection, documents, diagnosticService, prototypeService });
registerDocumentSymbolProvider({ connection, documents, documentService });
registerSemanticHighlightProvider({ connection, documents, documentService, includeService });

// Make the text document manager listen on the connection
documents.listen(connection);

// Listen on the connection
connection.listen();
