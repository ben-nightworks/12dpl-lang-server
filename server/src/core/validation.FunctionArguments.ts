/**
 * Function argument validation — detects type mismatches in function call arguments.
 * Issue #45: Invalid function arguments not detected as error
 *
 * Checks that each function call's arguments match at least one overload's
 * parameter types. Reports an error when no overload matches.
 */

import {
	Diagnostic,
	DiagnosticSeverity,
} from 'vscode-languageserver/node';

import type { ParameterSymbolInfo } from './types';
import {
	safeTokenText,
	safeTokenLine,
	safeTokenColumn,
	extractIdentifierFromDeclarator,
} from './validation.Common';
import { isSubtypeOf, isPromotableTo } from './typeHierarchy';

/** One overload's parameter list. */
type ParamList = ParameterSymbolInfo[];

/** All overloads for a function, keyed by name. */
export type FunctionSignatureMap = Map<string, ParamList[]>;

/**
 * Describes one function overload, including its parameter types
 * and the return type associated with those parameters.
 *
 * Keeping these together is important when multiple overloads have
 * the same number of parameters but return different types.
 */
export interface FunctionOverloadReturnSignature {
        /** Parameter definitions for this particular overload. */
        parameters: ParameterSymbolInfo[];

        /** Return type produced by this particular overload. */
        returnType: string;
}

/**
 * All overload-aware return signatures for functions, keyed by name.
 *
 * Each function name can have multiple signatures. The validator will
 * use the supplied argument types to identify the matching overload
 * and determine its corresponding return type.
 */
export type FunctionOverloadReturnMap =
        Map<string, FunctionOverloadReturnSignature[]>;

/**
 * Extracts parameter info from a function definition's declarator context.
 */
function extractParams(declaratorCtx: any): ParamList {
	const params: ParamList = [];
	try {
		let cur = declaratorCtx?.directDeclarator?.() ?? declaratorCtx;
		while (cur) {
			try {
				const pt = cur.parameterTypeList?.();
				if (pt) {
					const plist = pt.parameterList?.();
					for (const pd of plist?.parameterDeclaration_list?.() ?? []) {
						const typeText = pd?.declarationSpecifiers?.()?.getText?.() ?? '';
						const nameText = safeTokenText(pd?.Identifier?.()) ?? undefined;
						const byRef = !!pd?.And?.();
						const isArray = !!pd?.LeftBracket?.();
						params.push({ name: nameText, type: typeText, byRef, isArray });
					}
					return params;
				}
			} catch { /* ignore */ }
			try { cur = cur.directDeclarator?.() ?? null; } catch { break; }
		}
	} catch { /* ignore */ }
	return params;
}

/**
 * Builds a displayable parameter signature like "Dynamic_Integer, Integer".
 */
function formatParamTypes(params: ParamList): string {
	return params.map(p => {
		let t = p.type ?? '?';
		if (p.isArray) t += '[]';
		return t;
	}).join(', ');
}

/**
 * Returns true if the expression is definitely a temporary (not an lvalue).
 * Only flags obvious cases: numeric and string literals (optionally negated).
 * Used to detect passing a temporary to a reference parameter.
 */
function isTemporaryExpression(argCtx: any): boolean {
	try {
		const text = argCtx?.getText?.();
		if (!text) return false;

		// String literal
		if (text.startsWith('"') && text.endsWith('"')) return true;

		// Integer literal (optionally negated, including hex)
		if (/^-?[0-9]+$/.test(text)) return true;
		if (/^-?0x[0-9a-fA-F]+$/i.test(text)) return true;

		// Real literal (optionally negated)
		if (/^-?[0-9]*\.[0-9]+$/.test(text)) return true;

		return false;
	} catch { return false; }
}

/**
 * Checks whether a given argument type is compatible with a parameter type.
 * In 12dPL, Integer and Real are numerically compatible.
 */
function isTypeCompatible(argType: string, paramType: string, paramIsArray: boolean): boolean {
	if (!argType || !paramType) return true; // unknown types — don't flag

	if (argType === paramType) return true;

	// Automatic type promotions (e.g. Integer→Real, Point→Segment)
	if (!paramIsArray && isPromotableTo(argType, paramType)) return true;

	// Built-in type inheritance (e.g. Panel is-a Widget)
	if (isSubtypeOf(argType, paramType)) return true;

	return false;
}

/**
 * Tries to resolve the type of an argument expression.
 * Handles simple identifiers, literals, and function calls.
 * Returns undefined if the type cannot be determined.
 */
/**
 * Tries to resolve the type of an argument expression.
 *
 * Handles:
 * - Text, integer and real literals.
 * - Identifiers declared in the current scope.
 * - Nested function calls, including overloaded functions.
 *
 * @param argCtx - ANTLR expression context for the argument.
 * @param declaredVars - Variables declared in the current scope.
 * @param returnTypeResolver - Resolves a function call using its name
 *                             and actual argument expressions.
 * @returns The resolved type, or undefined if it cannot be determined.
 */
function resolveArgType(
        argCtx: any,
        declaredVars: Map<string, string>,
        returnTypeResolver?: (name: string, args: any[]) => string | undefined
): string | undefined {
        try {
                const text = argCtx?.getText?.();
                if (!text) return undefined;

                // String literal
                if (text.startsWith('"') && text.endsWith('"')) return 'Text';

                // Integer literal
                if (/^[0-9]+$/.test(text) || /^0x[0-9a-fA-F]+$/i.test(text)) return 'Integer';

                // Real literal
                if (/^[0-9]*\.[0-9]+$/.test(text)) return 'Real';

                // Simple identifier — look up in declared variables
                const varType = declaredVars.get(text);
                if (varType) return varType;

                // Function call — extract its name and argument expressions.
                // Passing the expressions allows the resolver to select the
                // correct overload and recursively resolve nested calls.
                if (returnTypeResolver) {
                        const call = extractFunctionCallInfo(argCtx);

                        if (call) {
                                const rt = returnTypeResolver(call.name, call.args);
                                if (rt && rt !== 'void') return rt;
                        }
                }

                return undefined;
        } catch {
                return undefined;
        }
}

/**
 * Extracts the name and argument expressions from a function call.
 *
 * Walks down through assignment/conditional/logical/... expression
 * wrappers to find a postfixExpression containing parentheses.
 *
 * @param ctx - ANTLR expression context.
 * @returns Function name and argument expressions, or undefined.
 */
function extractFunctionCallInfo(
        ctx: any
): { name: string; args: any[] } | undefined {
        try {
                let cur = ctx;

                for (let depth = 0; depth < 25 && cur; depth++) {

                        // Check whether this is a function call.
                        const leftParens = cur.LeftParen_list?.();

                        if (leftParens && leftParens.length > 0) {
                                const primary = cur.primaryExpression?.();
                                const idNode = primary?.Identifier?.();
                                const name = safeTokenText(idNode);

                                if (!name) return undefined;

                                // Extract the actual argument expressions.
                                const argLists = cur.argumentExpressionList_list?.() ?? [];
                                const argList = argLists.length > 0 ? argLists[0] : null;

                                const args = argList?.assignmentExpression_list?.() ?? [];

                                return { name, args };
                        }

                        // Only descend through single-child wrappers.
                        const children = cur.children;

                        if (children && children.length === 1) {
                                cur = children[0];
                        } else {
                                break;
                        }
                }
        } catch {
                // Ignore malformed or incomplete parse-tree expressions.
        }

        return undefined;
}

/**
 * Validates that function call arguments match at least one overload's parameter types.
 *
 * @param tree - ANTLR parse tree
 * @param externalSignatures - Map of function name → array of overload param lists
 *   (from prototypes, include files, etc.)
 */
export function validateFunctionArguments(
        tree: any,
        externalSignatures: FunctionSignatureMap,
        externalReturnTypes: Map<string, string> = new Map(),
        externalOverloadReturnTypes: FunctionOverloadReturnMap = new Map()
): Diagnostic[] {
	const diagnostics: Diagnostic[] = [];

	// Pass 1: Collect all function signatures and return types (global)
	const localSignatures: FunctionSignatureMap = new Map();

	/**
	 * Stores the return type alongside the parameters for each local overload.
	 * This prevents one overload's return type from replacing another's.
	 */
	const localOverloadReturnTypes: FunctionOverloadReturnMap = new Map();

// Retained as a fallback for legacy return-type information.
const localReturnTypes = new Map<string, string>();

	const getTypeText = (ctx: any): string | undefined => {
		try {
			const text = ctx?.declarationSpecifiers?.()?.getText?.();
			return typeof text === 'string' && text.length ? text : undefined;
		} catch { return undefined; }
	};

	const sigCollector: any = {
		visitTerminal() { return undefined; },
		visitErrorNode() { return undefined; },
		visitChildren(ctx: any) {
			for (const child of ctx?.children ?? []) {
				if (child && typeof child.accept === 'function') child.accept(sigCollector);
			}
			return undefined;
		},
		visitFunctionDefinition(ctx: any) {
			const decl = ctx?.declarator?.();
			const info = extractIdentifierFromDeclarator(decl);
			if (info) {
				const params = extractParams(decl);
				const existing = localSignatures.get(info.name);
				if (existing) {
					existing.push(params);
				} else {
					localSignatures.set(info.name, [params]);
				}
				const returnType = getTypeText(ctx);

				if (returnType) {
						// Retain the legacy return type for compatibility.
						localReturnTypes.set(info.name, returnType);

						// Store the complete overload information.
						const existingReturnSignatures =
								localOverloadReturnTypes.get(info.name) ?? [];

						existingReturnSignatures.push({
								parameters: params,
								returnType: returnType
						});

						localOverloadReturnTypes.set(
								info.name,
								existingReturnSignatures
						);
				}
			}
			return sigCollector.visitChildren(ctx);
		}
	};
	try { tree.accept(sigCollector); } catch { /* ignore */ }

	const resolveSignatures = (name: string): ParamList[] | undefined => {
		const local = localSignatures.get(name);
		const external = externalSignatures.get(name);
		if (local && external) return [...local, ...external];
		return local ?? external;
	};

	/**
	 * Resolves the return type of a function call.
	 *
	 * Uses the actual argument expressions to select the matching overload.
	 * Nested function calls are resolved recursively through resolveArgType().
	 *
	 * Local overloads take precedence over external overloads, matching the
	 * existing local-versus-external return-type resolution behaviour.
	 *
	 * @param name - Name of the function being called.
	 * @param args - Actual argument expressions from the call.
	 * @returns The matching overload's return type, or undefined.
	 */
	const resolveReturnType = (
			name: string,
			args: any[]
	): string | undefined => {

			// Prefer local overload definitions when available.
			const overloads =
					localOverloadReturnTypes.get(name) ??
					externalOverloadReturnTypes.get(name);

			if (overloads && overloads.length > 0) {

					// Resolve argument types. This also handles nested calls.
					const argTypes = args.map(
							(arg: any) =>
									resolveArgType(arg, scopedVars, resolveReturnType)
					);

					// First eliminate overloads with the wrong argument count.
					const countMatches = overloads.filter(
							overload => overload.parameters.length === args.length
					);

					// Keep only overloads compatible with the supplied arguments.
					const typeMatches = countMatches.filter(overload =>
							overload.parameters.every((param, i) => {
									const argType = argTypes[i];

									// Unknown types cannot rule out an overload.
									if (!argType || !param.type) return true;

									return isTypeCompatible(
											argType,
											param.type,
											!!param.isArray
									);
							})
					);

					if (typeMatches.length === 0) {
							return undefined;
					}

					// Prefer the overload with the greatest number of exact
					// parameter-type matches. This helps distinguish, for
					// example, Integer from Real when both are compatible.
					const getExactMatchScore = (
							overload: FunctionOverloadReturnSignature
					): number => {
							return overload.parameters.reduce((score, param, i) => {
									return score +
											(argTypes[i] &&
											param.type === argTypes[i] ? 1 : 0);
							}, 0);
					};

					// Find the highest exact-match score amongst the compatible overloads.
					const bestScore = Math.max(
							...typeMatches.map(getExactMatchScore)
					);

					// Keep only overloads with that highest score.
					const bestMatches = typeMatches.filter(
							overload => getExactMatchScore(overload) === bestScore
					);

					// If equally good overloads produce different return types, we cannot
					// reliably determine the result type. Return undefined rather than
					// selecting an arbitrary overload and potentially reporting a false error.
					const possibleReturnTypes = new Set(
							bestMatches.map(overload => overload.returnType)
					);

					if (possibleReturnTypes.size > 1) {
							return undefined;
					}

					// All best matches agree on the return type, so it is safe to use it.
					return bestMatches[0]?.returnType;
			}

			// Legacy fallback when no overload-aware information is available.
			return localReturnTypes.get(name) ?? externalReturnTypes.get(name);
	};

	// Pass 2: Check function calls with scoped variable tracking.
	// Each function body gets its own variable scope so that identically-named
	// variables in different functions don't interfere with each other.
	let scopedVars = new Map<string, string>();

	const collectVarsFromDecl = (ctx: any) => {
		const declType = getTypeText(ctx);
		if (declType) {
			const list = ctx?.initDeclaratorList?.();
			try {
				for (const initDecl of list?.initDeclarator_list?.() ?? []) {
					const declarator = initDecl?.declarator?.();
					const info = extractIdentifierFromDeclarator(declarator);
					if (info) {
						scopedVars.set(info.name, declType);
					}
				}
			} catch { /* ignore */ }
		}
	};

	const checker: any = {
		visitTerminal() { return undefined; },
		visitErrorNode() { return undefined; },
		visitChildren(ctx: any) {
			for (const child of ctx?.children ?? []) {
				if (child && typeof child.accept === 'function') child.accept(checker);
			}
			return undefined;
		},
		visitFunctionDefinition(ctx: any) {
			// Start a fresh scope for this function's body
			const outerVars = scopedVars;
			scopedVars = new Map<string, string>();

			// Collect parameters into the new scope
			const decl = ctx?.declarator?.();
			const params = extractParams(decl);
			for (const p of params) {
				if (p.name && p.type) scopedVars.set(p.name, p.type);
			}

			// Visit the function body (collects local vars + checks calls)
			checker.visitChildren(ctx);

			// Restore outer scope
			scopedVars = outerVars;
			return undefined;
		},
		visitDeclaration(ctx: any) {
			collectVarsFromDecl(ctx);
			return checker.visitChildren(ctx);
		},
		visitForDeclaration(ctx: any) {
			collectVarsFromDecl(ctx);
			return checker.visitChildren(ctx);
		},
		visitParameterDeclaration(ctx: any) {
			try {
				const typeText = ctx?.declarationSpecifiers?.()?.getText?.();
				const idNode = ctx?.Identifier?.();
				const name = safeTokenText(idNode);
				if (name && typeText) {
					scopedVars.set(name, typeText);
				}
			} catch { /* ignore */ }
			return checker.visitChildren(ctx);
		},
		visitPostfixExpression(ctx: any) {
			try {
				const leftParenTokens = ctx?.LeftParen_list?.();
				if (!leftParenTokens || leftParenTokens.length === 0) {
					return checker.visitChildren(ctx);
				}

				const primary = ctx?.primaryExpression?.();
				const idNode = primary?.Identifier?.();
				const funcName = safeTokenText(idNode);
				if (!funcName) return checker.visitChildren(ctx);

				const overloads = resolveSignatures(funcName);
				if (!overloads || overloads.length === 0) {
					return checker.visitChildren(ctx);
				}

				// Get the argument expressions
				const argLists = ctx?.argumentExpressionList_list?.() ?? [];
				const argList = argLists.length > 0 ? argLists[0] : null;
				const argExprs = argList?.assignmentExpression_list?.() ?? [];
				const argCount = argExprs.length;

				const line = safeTokenLine(idNode);
				const column = safeTokenColumn(idNode);
				if (line === null || column === null) return checker.visitChildren(ctx);

				// First check: does any overload match by parameter count?
				const countMatches = overloads.filter(params => params.length === argCount);

				if (countMatches.length === 0) {
					const expectedCounts = [...new Set(overloads.map(p => p.length))].sort().join(' or ');
					diagnostics.push({
						severity: DiagnosticSeverity.Error,
						range: {
							start: { line: line - 1, character: column },
							end: { line: line - 1, character: column + funcName.length }
						},
						message: `Function '${funcName}' expects ${expectedCounts} argument(s) but got ${argCount}`
					});
				} else {
					// Check type compatibility for overloads with matching count
					const argTypes: (string | undefined)[] = argExprs.map(
						(arg: any) => resolveArgType(arg, scopedVars, resolveReturnType)
					);

					const anyOverloadMatches = countMatches.some(params =>
						params.every((param, i) => {
							const argType = argTypes[i];
							if (!argType || !param.type) return true;
							return isTypeCompatible(argType, param.type, !!param.isArray);
						})
					);

					if (!anyOverloadMatches) {
						const argTypeStr = argTypes.map(t => t ?? '?').join(', ');
						const expectedSigs = countMatches
							.map(params => `${funcName}(${formatParamTypes(params)})`)
							.join('; ');
						diagnostics.push({
							severity: DiagnosticSeverity.Error,
							range: {
								start: { line: line - 1, character: column },
								end: { line: line - 1, character: column + funcName.length }
							},
							message: `Function call '${funcName}' args mismatch — got (${argTypeStr}), expected ${expectedSigs}`
						});
					}

					// Check: reference parameter receives a temporary value.
					// Only warn if ALL count-matching overloads require byRef at this position,
					// so that a non-byRef overload suppresses the warning.
					for (let i = 0; i < argExprs.length; i++) {
						const allByRef = countMatches.every(params => params[i]?.byRef === true);
						if (!allByRef) continue;
						if (!isTemporaryExpression(argExprs[i])) continue;

						const argStart = argExprs[i]?.start;
						const argLine = argStart?.line ?? null;
						const argColumn = argStart?.column ?? null;
						if (argLine === null || argColumn === null) continue;

						const argText = argExprs[i]?.getText?.() ?? '';
						diagnostics.push({
							severity: DiagnosticSeverity.Warning,
							range: {
								start: { line: argLine - 1, character: argColumn },
								end: { line: argLine - 1, character: argColumn + argText.length }
							},
							message: `Argument ${i + 1} of '${funcName}' is a reference parameter but value is a temporary`
						});
					}
				}
			} catch { /* ignore */ }

			// Visit children but skip primary (already handled above)
			const children: any[] = ctx?.children ?? [];
			for (const child of children) {
				if (child && typeof child.accept === 'function') {
					const isPrimary = child.constructor?.name === 'PrimaryExpressionContext';
					if (!isPrimary) child.accept(checker);
				}
			}
			return undefined;
		}
	};

	try { tree.accept(checker); } catch { /* ignore */ }

	return diagnostics;
}
