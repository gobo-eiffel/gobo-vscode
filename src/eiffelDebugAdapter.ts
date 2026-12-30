import * as vscode from 'vscode';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { spawn } from 'child_process';
import { compileEiffelSystem, getExecutableName, getEnvironmentVariables } from './eiffelCompiler';
import { expandEnvVars } from './eiffelUtilities';
import { EiffelDebugger, EiffelApplicationOptions, EiffelDebuggerTimeoutError } from './eiffelDebugger';
import { ExceptionCategoryProvider, normalizeExceptionCategories, isExceptionCategoryId } from './eiffelExceptionCategories';
import type { ChildProcessWithoutNullStreams } from 'child_process';
import { Readable, Writable } from 'stream';

export function activateEiffelDebugAdapter(context: vscode.ExtensionContext) {
	// Exception categories.
	const eiffelDebugSessions = new Set<vscode.DebugSession>();
	context.subscriptions.push(
		vscode.debug.onDidStartDebugSession(session => {
			if (session.type === 'eiffel') {
				eiffelDebugSessions.add(session);
			}
		}),
		vscode.debug.onDidTerminateDebugSession(session => {
			eiffelDebugSessions.delete(session);
		})
	);
	const exceptionCategoryProvider = new ExceptionCategoryProvider(context);
	const exceptionCategoryView = vscode.window.createTreeView(
		'goboEiffelExceptionCategories',
		{
			treeDataProvider: exceptionCategoryProvider,
			showCollapseAll: true
		}
	);
	context.subscriptions.push(exceptionCategoryView);
	context.subscriptions.push(
		exceptionCategoryView.onDidChangeCheckboxState(async event => {
			for (const [item, state] of event.items) {
				if (!item.category.children) {
					exceptionCategoryProvider.setChecked(
						item,
						state === vscode.TreeItemCheckboxState.Checked
					);
				}
			}
			exceptionCategoryProvider.refresh();
			await exceptionCategoryProvider.persist();
			await updateExceptionCategoriesInSessions(
				eiffelDebugSessions,
				exceptionCategoryProvider.getEnabledCategories()
			);
		})
	);

	// Register debug configuration provider
	const provider: vscode.DebugConfigurationProvider = {
		async resolveDebugConfiguration(folder, config) {
			// Add missing parts to the Launch config before executing it.
			config = config || {};
			if (!config.type) {
				config.type = 'eiffel';
			}
			if (!config.name) {
				config.name = 'Compile & Run Eiffel System';
			}
			if (!config.request) {
				config.request = 'launch';
			}
			if (!config.ecfFile) {
				const editor = vscode.window.activeTextEditor;
				if (!editor) {
					vscode.window.showErrorMessage('No active editor to run');
					return undefined;
				}
				config.ecfFile = editor.document.fileName;
			} else {
				let filePath = config.ecfFile;
				filePath = await expandEnvVars(filePath, await getEnvironmentVariables(context), context);
				if (!filePath) {
					vscode.window.showErrorMessage('ECF filename empty');
					return undefined;
				}
				if (!path.isAbsolute(filePath)) {
					const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
					if (!workspaceFolder) {
						// No workspace open.
						vscode.window.showErrorMessage('No workspace open');
						return undefined;
					}
					filePath = path.join(workspaceFolder.uri.fsPath, filePath);
				}
				config.ecfFile = filePath;
			}
			if (config.ecfTarget) {
				config.ecfTarget = await expandEnvVars(config.ecfTarget, await getEnvironmentVariables(context), context);
			}
			if (config.buildDir) {
				let dirPath = config.buildDir;
				dirPath = await expandEnvVars(dirPath, await getEnvironmentVariables(context), context);
				if (dirPath && !path.isAbsolute(dirPath)) {
					const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
					if (!workspaceFolder) {
						// No workspace open.
						vscode.window.showErrorMessage('No workspace open');
						return undefined;
					}
					dirPath = path.join(workspaceFolder.uri.fsPath, dirPath);
				}
				config.buildDir = dirPath;
			}
			if (config.workingDir) {
				let dirPath = config.workingDir;
				dirPath = await expandEnvVars(dirPath, await getEnvironmentVariables(context), context);
				if (dirPath && !path.isAbsolute(dirPath)) {
					const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
					if (!workspaceFolder) {
						// No workspace open.
						vscode.window.showErrorMessage('No workspace open');
						return undefined;
					}
					dirPath = path.join(workspaceFolder.uri.fsPath, dirPath);
				}
				config.workingDir = dirPath;
			}
			config.goboExceptionCategories = exceptionCategoryProvider.getEnabledCategories();
			return config;
		}
	};
	context.subscriptions.push(
		vscode.debug.registerDebugConfigurationProvider('eiffel', provider)
	);

	// Register debug adapter factory
	const factory: vscode.DebugAdapterDescriptorFactory = {
		createDebugAdapterDescriptor(session: vscode.DebugSession) {
			const emitter = new vscode.EventEmitter<vscode.DebugProtocolMessage>();
			let child: ChildProcessWithoutNullStreams | undefined = undefined;
			let eiffelDebugger: EiffelDebugger | undefined = undefined;
			let exited = false;
			let terminated = false;
			let launched = false;
			let stopped = true;
			let linesStartAt1 = true;
			let columnsStartAt1 = true;
			let nextFrameId = 1;
			let nextVariablesReference = 1;
			let nextLocationReference = 1;
			let stoppedGeneration = 0;
			let applicationExited = false;
			let applicationExiting = false;

			// Eiffel exception categories.
			let enabledExceptionCategories = normalizeExceptionCategories(
				session.configuration.goboExceptionCategories
			);

			// These maps are used by the DAP scopes/variables requests.
			const variablesReferences = new Map<number, { kind: string, id: string, threadId?: number, typeId?: number }>();
			const frameIds = new Map<number, { threadId: number, frameId: string }>();
			const locationReferences = new Map<number, { source: { name: string, path: string}, line: number, column: number }>();

			function sendEvent(event: string, body: Record<string, unknown> = {}) {
				emitter.fire({
					type: 'event',
					event,
					body
				} as vscode.DebugProtocolMessage);
			}

			function sendResponse(
				request: any,
				success: boolean,
				body?: unknown,
				message?: string
			) {
				const response: any = {
					type: 'response',
					request_seq: request.seq,
					success,
					command: request.command
				};
				if (body !== undefined) {
					response.body = body;
				}
				if (message) {
					response.message = message;
				}
				emitter.fire(response);
			}

			function sendErrorResponse(
				request: any,
				message: string
			) {
				sendResponse(request, false, undefined, message);
			}

			function sendOutput(
				output: string,
				category: string = 'console'
			) {
				sendEvent('output', { category, output });
			}

			async function handleRequest(request: any): Promise<void> {
				const args = request.arguments ?? {};
				const debugMode = ((session.configuration.debugMode) ? true : false);

				try {
					switch (request.command) {
					case 'initialize': {
						linesStartAt1 = args.linesStartAt1 ?? true;
						columnsStartAt1 = args.columnsStartAt1 ?? true;
						sendResponse(request, true, {
							supportsConfigurationDoneRequest: true,
							supportsEvaluateForHovers: false,
							supportsSetVariable: false,
							supportsTerminateRequest: true,
							supportsFunctionBreakpoints: false,
							supportsConditionalBreakpoints: false,
							supportsHitConditionalBreakpoints: false,
							supportsDelayedStackTraceLoading: debugMode,
							supportsStepBack: false,
							supportsRestartRequest: false,
							supportsRestartFrame: false,
							supportsGotoTargetsRequest: false,
							supportsStepInTargetsRequest: false,
							supportsCompletionsRequest: false,
							supportsModulesRequest: false,
							supportsCancelRequest: false,
							supportsSingleThreadExecutionRequests: false,
							exceptionBreakpointFilters: [
								{
									filter: 'raised',
									label: 'Raised Exceptions',
									description: 'Break whenever an Eiffel exception is raised.',
									default: true
								},
								{
									filter: 'uncaught',
									label: 'Uncaught Exceptions',
									description: 'Break when an Eiffel exception is not rescued.',
									default: false
								},
								{
									filter: 'unretried',
									label: 'Unretried Exceptions',
									description: 'Break when an Eiffel exception is not rescued by a clause with a \'retry\' instruction.',
									default: false
								}
							]
						});
						return;
					}
					case 'launch': {
						try {
							if (launched) {
								throw new Error('Eiffel application has already been launched.');
							}
							launched = true;

							const filePath = session.configuration.ecfFile ?? '';
							const defaultCwd = ((fs.existsSync(filePath)) ? path.dirname(filePath) : vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '.');
							const ecfTarget = session.configuration.ecfTarget;
							const compilationOptions = session.configuration.compilationOptions ?? [];
							const buildDir = session.configuration.buildDir || defaultCwd;
							const workingDir = session.configuration.workingDir || buildDir;
							const args: string[] = session.configuration.args ?? [];
							const userEnv = session.configuration.environmentVariables ?? {};
							const environmentVariables: NodeJS.ProcessEnv = {...process.env, ...userEnv};
							const compileOnly = session.configuration.compileOnly ?? false;
							const runOnly = session.configuration.runOnly ?? false;
							if (!runOnly) {
								const code = await compileEiffelSystem(
									filePath,
									ecfTarget,
									compilationOptions,
									debugMode,
									buildDir,
									environmentVariables,
									context
								);

								if (compileOnly || code !== 0) {
									sendResponse(request, true);
									sendOutput(
										code !== 0
											? `Compilation failed with exit code ${code}.\n`
											: 'Compilation completed; execution skipped.\n'
									);
									terminate();
									return;
								}
							}

							// Ensure the Debug Console (REPL) is visible
							vscode.commands.executeCommand('workbench.debug.action.toggleRepl');

							const name = await getExecutableName(filePath, ecfTarget, buildDir, context);
							if (!name) {
								throw new Error(`No executable name found for ${filePath}`);
							}
							const exeFile = path.join(buildDir, name + (os.platform() === 'win32' ? '.exe' : ''));
							if (!fs.existsSync(exeFile)) {
								throw new Error(`Executable not found: ${exeFile}`);
							}
							if (os.platform() !== 'win32') {
								try {
									fs.accessSync(exeFile, fs.constants.X_OK);
								} catch {
									throw new Error(`File is not executable: ${exeFile}`);
								}
							}
							await start(exeFile, args, {
								cwd: workingDir,
								env: environmentVariables
							}, debugMode);
							sendResponse(request, true);
							sendEvent('initialized');
						} catch (error) {
							stop();
							sendErrorResponse(request, error instanceof Error ? error.message : String(error));
						}
						return;
					}

					case 'setBreakpoints': {
						if (!debugMode) {
							sendResponse(request, true, { breakpoints: [] });
							return;
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const sourcePath = args.source?.path;
						if (typeof sourcePath !== 'string') {
							sendResponse(request, true, { breakpoints: [] });
							return;
						}
						const requestedBreakpoints = Array.isArray(args.breakpoints)
							? (args.breakpoints as Array<{ line: number }>).map(bp => ({
								line: (linesStartAt1 ? bp.line : bp.line + 1)
							}))
							: [];
						const reply = await eiffelDebugger.setBreakpoints(sourcePath, requestedBreakpoints);
						const breakpoints = Array.isArray(reply.body?.breakpoints) ? reply.body?.breakpoints : [];
						if (!linesStartAt1) {
							for (const breakpoint of breakpoints) {
								if (breakpoint.line && typeof breakpoint.line === 'number') {
									breakpoint.line--;
								}
							}
						}
						sendResponse(request, true, {
							breakpoints: breakpoints
						});
						return;
					}

					case 'setExceptionBreakpoints': {
						if (!debugMode) {
							sendResponse(request, true, { breakpoints: [] });
							return;
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const filters = args.filters;
						const reply = await eiffelDebugger.setExceptionBreakpoints(filters);
						const breakpoints = reply.body?.breakpoints ?? [];
						sendResponse(request, true, {
							breakpoints: breakpoints
						});
						return;
					}

					case 'goboEiffel/setExceptionCategories': {
						if (!debugMode) {
							sendResponse(request, true);
							return;
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						if (
							!Array.isArray(args.categories) ||
							!args.categories.every(isExceptionCategoryId)
						) {
							throw new Error('Invalid Eiffel exception categories.');
						}
						enabledExceptionCategories = normalizeExceptionCategories(args.categories);
						await eiffelDebugger.setExceptionCategories(enabledExceptionCategories);
						sendResponse(request, true);
						return;
					}

					case 'configurationDone': {
						if (!debugMode) {
							sendResponse(request, true);
							return;
						}
						try {
							if (!child || !isRunning()) {
								throw new Error('Eiffel application is not running.');
							}
							if (!eiffelDebugger) {
								throw new Error('Eiffel debugger is not available.');
							}
							stopped = false;
							await eiffelDebugger.configurationDone();
							sendResponse(request, true);
						} catch (error) {
							stopped = true;
							stop();
							sendErrorResponse(
								request,
								error instanceof Error ? error.message : String(error)
							);
						}
						return;
					}

					case 'threads': {
						if (!debugMode) {
							throw new Error("Debugging is not available when 'debugMode' is false.");
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const reply = await eiffelDebugger.threads();
						sendResponse(request, true, {
							threads: reply.body?.threads ?? []
						});
						return;
					}

					case 'stackTrace': {
						if (!debugMode) {
							throw new Error("Debugging is not available when 'debugMode' is false.");
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const threadId = args.threadId;
						const startFrame = args.startFrame ?? 0;
						const levels = args.levels ?? 0;
						const generation = stoppedGeneration;
						const reply = await eiffelDebugger.stackTrace(threadId, startFrame + 1, levels);
						if (generation !== stoppedGeneration) {
							sendErrorResponse(request, "Debug state changed while retrieving stack trace.");
							return;
						}
						const stackFrames = Array.isArray(reply.body?.stackFrames) ? reply.body?.stackFrames : [];
						const totalFrames = reply.body?.totalFrames ?? 0;
						for (const stackFrame of stackFrames) {
							if (!linesStartAt1) {
								stackFrame.line--;
							}
							if (!columnsStartAt1) {
								stackFrame.column--;
							}
							if (typeof stackFrame.id !== 'number') {
								frameIds.set(
									nextFrameId,
									stackFrame.id
								);
								stackFrame.id = nextFrameId;
								nextFrameId++;
							}
						}
						sendResponse(request, true, {
							stackFrames: stackFrames,
							totalFrames: totalFrames
						});
						return;
					}

					case 'scopes': {
						if (!debugMode) {
							throw new Error("Debugging is not available when 'debugMode' is false.");
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const frameId = frameIds.get(args.frameId);
						if (!frameId) {
							throw new Error(`Unknown frame id ${args.frameId}.`);
						}
						const generation = stoppedGeneration;
						const reply = await eiffelDebugger.scopes(frameId.threadId, frameId.frameId);
						if (generation !== stoppedGeneration) {
							sendErrorResponse(request, "Debug state changed while retrieving scopes.");
							return;
						}
						const scopes = Array.isArray(reply.body?.scopes) ? reply.body?.scopes : [];
						for (const scope of scopes) {
							if (typeof scope.variablesReference !== 'number') {
								variablesReferences.set(
									nextVariablesReference,
									scope.variablesReference
								);
								scope.variablesReference = nextVariablesReference;
								nextVariablesReference++;
							}
						}
						sendResponse(request, true, { scopes });
						return;
					}

					case 'variables': {
						if (!debugMode) {
							throw new Error("Debugging is not available when 'debugMode' is false.");
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const filter = args.filter ?? "all";
						const start = args.start ?? 0;
						const count = args.count ?? 0;
						const variablesReference = variablesReferences.get(args.variablesReference);
						if (!variablesReference) {
							throw new Error(`Unknown variables reference ${args.variablesReference}.`);
						}
						let reply;
						const generation = stoppedGeneration;
						switch (variablesReference.kind) {
							case 'arguments': {
								const threadId = variablesReference.threadId ?? 0;
								reply = await eiffelDebugger.argumentVariables(threadId, variablesReference.id, filter, start, count);
								break;
							}
							case 'locals': {
								const threadId = variablesReference.threadId ?? 0;
								reply = await eiffelDebugger.localVariables(threadId, variablesReference.id, filter, start, count);
								break;
							}
							case 'object_test_locals': {
								const threadId = variablesReference.threadId ?? 0;
								reply = await eiffelDebugger.objectTestLocalVariables(threadId, variablesReference.id, filter, start, count);
								break;
							}
							case 'iteration_cursors': {
								const threadId = variablesReference.threadId ?? 0;
								reply = await eiffelDebugger.iterationCursorVariables(threadId, variablesReference.id, filter, start, count);
								break;
							}
							case 'inline_separate_arguments': {
								const threadId = variablesReference.threadId ?? 0;
								reply = await eiffelDebugger.inlineSeparateArgumentVariables(threadId, variablesReference.id, filter, start, count);
								break;
							}
							case 'attributes': {
								const typeId = variablesReference.typeId ?? 0;
								reply = await eiffelDebugger.attributeVariables(variablesReference.id, typeId, filter, start, count);
								break;
							}
							case 'scoop': {
								const threadId = variablesReference.threadId ?? 0;
								reply = await eiffelDebugger.scoopVariables(threadId, filter, start, count);
								break;
							}
							case 'scoop_region': {
								reply = await eiffelDebugger.scoopRegionVariables(variablesReference.id, filter, start, count);
								break;
							}
							case 'scoop_session': {
								reply = await eiffelDebugger.scoopSessionVariables(variablesReference.id, filter, start, count);
								break;
							}
							default: {
								throw new Error(`Unknown variable kind ${variablesReference.kind}.`);
							}
						}
						if (generation !== stoppedGeneration) {
							sendErrorResponse(request, "Debug state changed while retrieving variables.");
							return;
						}
						const variables = Array.isArray(reply.body?.variables) ? reply.body?.variables : [];
						for (const variable of variables) {
							if (typeof variable.variablesReference !== 'number') {
								variablesReferences.set(
									nextVariablesReference,
									variable.variablesReference
								);
								variable.variablesReference = nextVariablesReference;
								nextVariablesReference++;
							}
							const declarationLocationReference = variable.declarationLocationReference;
							if (declarationLocationReference && typeof declarationLocationReference !== 'number') {
								if (!linesStartAt1) {
									if (declarationLocationReference.line && typeof declarationLocationReference.line === 'number') {
										declarationLocationReference.line--;
									}
								}
								if (!columnsStartAt1) {
									if (declarationLocationReference.column && typeof declarationLocationReference.column === 'number') {
										declarationLocationReference.column--;
									}
								}
								locationReferences.set(
									nextLocationReference,
									declarationLocationReference
								);
								variable.declarationLocationReference = nextLocationReference;
								// `declarationLocationReference` does not seem to be supported in VS Code.
								// Use `valueLocationReference` as a workaround.
								variable.valueLocationReference = nextLocationReference;
								nextLocationReference++;
							}
						}
						sendResponse(request, true, { variables });
						return;
					}

					case 'locations': {
						if (!debugMode) {
							throw new Error("Debugging is not available when 'debugMode' is false.");
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const locationReference = locationReferences.get(args.locationReference);
						if (!locationReference) {
							throw new Error(`Unknown location reference ${args.locationReference}.`);
						}
						sendResponse(request, true, locationReference);
						return;
					}

					case 'continue': {
						if (!debugMode) {
							throw new Error("Debugging is not available when 'debugMode' is false.");
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const threadId = args.threadId;
						try {
							stoppedGeneration++;
							frameIds.clear();
							variablesReferences.clear();
							locationReferences.clear();
							nextFrameId = 1;
							nextVariablesReference = 1;
							nextLocationReference = 1;
							stopped = false;
							const reply = await eiffelDebugger.continue();
							sendResponse(request, true, reply.body);
						} catch (error) {
							stopped = true;
							sendErrorResponse(
								request,
								error instanceof Error ? error.message : String(error)
							);
						}
						return;
					}

					case 'pause': {
						if (!debugMode) {
							throw new Error("Debugging is not available when 'debugMode' is false.");
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const threadId = args.threadId;
						const reply = await eiffelDebugger.pause();
						sendResponse(request, true, {});
						return;
					}

					case 'next': {
						if (!debugMode) {
							throw new Error("Debugging is not available when 'debugMode' is false.");
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const threadId = args.threadId;
						try {
							stoppedGeneration++;
							frameIds.clear();
							variablesReferences.clear();
							locationReferences.clear();
							nextFrameId = 1;
							nextVariablesReference = 1;
							nextLocationReference = 1;
							stopped = false;
							const reply = await eiffelDebugger.next(threadId);
							sendResponse(request, true, reply.body);
						} catch (error) {
							stopped = true;
							sendErrorResponse(
								request,
								error instanceof Error ? error.message : String(error)
							);
						}
						return;
					}

					case 'stepIn': {
						if (!debugMode) {
							throw new Error("Debugging is not available when 'debugMode' is false.");
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const threadId = args.threadId;
						try {
							stoppedGeneration++;
							frameIds.clear();
							variablesReferences.clear();
							locationReferences.clear();
							nextFrameId = 1;
							nextVariablesReference = 1;
							nextLocationReference = 1;
							stopped = false;
							const reply = await eiffelDebugger.stepIn(threadId);
							sendResponse(request, true, reply.body);
						} catch (error) {
							stopped = true;
							sendErrorResponse(
								request,
								error instanceof Error ? error.message : String(error)
							);
						}
						return;
					}

					case 'stepOut': {
						if (!debugMode) {
							throw new Error("Debugging is not available when 'debugMode' is false.");
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const threadId = args.threadId;
						try {
							stoppedGeneration++;
							frameIds.clear();
							variablesReferences.clear();
							locationReferences.clear();
							nextFrameId = 1;
							nextVariablesReference = 1;
							nextLocationReference = 1;
							stopped = false;
							const reply = await eiffelDebugger.stepOut(threadId);
							sendResponse(request, true, reply.body);
						} catch (error) {
							stopped = true;
							sendErrorResponse(
								request,
								error instanceof Error ? error.message : String(error)
							);
						}
						return;
					}

					case 'evaluate': {
						const expression = args.expression;
						if (!debugMode) {
							if (args.context === 'repl') {
								// Debug Console REPL input is sent to the running program's standard input.
								writeInput(expression + '\n');
								sendResponse(request, true, {
									result: '',
									variablesReference: 0
								});
								return;
							}
							throw new Error("Debugging is not available when 'debugMode' is false.");
						}
						if (!child || !isRunning()) {
							throw new Error('Eiffel application is not running.');
						}
						if (!eiffelDebugger) {
							throw new Error('Eiffel debugger is not available.');
						}
						const frameId = args.frameId;
						const context = args.context;
						if (typeof expression !== 'string') {
							sendErrorResponse(request, 'Missing expression.');
							return;
						}
						if (!stopped) {
							if (args.context === 'repl') {
								// Debug Console REPL input is sent to the running program's standard input.
								writeInput(expression + '\n');
								sendResponse(request, true, {
									result: '',
									variablesReference: 0
								});
								return;
							}
							sendErrorResponse(request, "The application is not stopped.");
							return;
						}
						sendErrorResponse(request, "Debug evaluation unavailable.");
						return;
					}

					case 'disconnect': {
						try {
							if (!child || !isRunning()) {
								throw new Error('Eiffel application is not running.');
							}
							const oldDebugger = eiffelDebugger;
							if (!oldDebugger) {
								throw new Error('Eiffel debugger is not available.');
							}
							eiffelDebugger = undefined;
							await oldDebugger.disconnect();
						} catch {
							// The runtime may already have exited or closed its pipes.
						} finally {
							stop();
							sendResponse(request, true);
							terminate();
						}
						return;
					}

					case 'terminate': {
						stop();
						sendResponse(request, true);
						// Note that `terminate()` will be invoked by 
						// `child.on('exit', ...)`.
						return;
					}

					default:
						sendErrorResponse(request, `Unsupported DAP request: ${request.command}`);
						return;
					}

				} catch (error) {
					sendErrorResponse(request, error instanceof Error ? error.message : String(error));
				}
			}

			function isRunning(): boolean {
				return !!(child) &&
					!exited &&
					child.exitCode === null &&
					child.signalCode === null;
			}

			async function start(
				program: string,
				args: string[],
				options: EiffelApplicationOptions,
				debugMode: boolean
			): Promise<void> {
				if (child) {
					throw new Error('Eiffel application has already been started.');
				}

				const GOBO_DEBUG_PIPE_IN = 4;
				const GOBO_DEBUG_PIPE_OUT = 3;

				const environment = { ...options.env };

				// Do not inherit debugger pipe settings in run mode.
				delete environment.GOBO_DEBUG_PIPE_IN;
				delete environment.GOBO_DEBUG_PIPE_OUT;

				const stdio: any = debugMode
					? ['pipe', 'pipe', 'pipe', 'pipe', 'pipe']
					: ['pipe', 'pipe', 'pipe'];

				if (debugMode) {
					environment.GOBO_DEBUG_PIPE_IN = GOBO_DEBUG_PIPE_IN.toString();
					environment.GOBO_DEBUG_PIPE_OUT = GOBO_DEBUG_PIPE_OUT.toString();
				}

				
				child = spawn(program, args, {
					cwd: options.cwd,
					env: environment,
					stdio: stdio
				});

				child.stdout.on('data', data => {
					sendOutput(data.toString(), 'stdout');
				});

				child.stderr.on('data', data => {
					sendOutput(data.toString(), 'stderr');
				});

				child.on('error', error => {
					sendOutput(`Failed to run Eiffel application: ${error.message}\n`);
					closeDebugger(new Error(`Failed to run Eiffel application: ${error.message}`));
					finish();
					terminate();
				});

				child.on('exit', (code, signal) => {
					applicationExited = true;
					closeDebugger(new Error('Eiffel application exited.'));
					exit(code, signal);
					terminate();
				});

				if (debugMode) {
					// FD 3: Eiffel application -> Debug adapter.
					const eiffelDebuggerOutput = child.stdio[GOBO_DEBUG_PIPE_OUT] as Readable;
					if (!eiffelDebuggerOutput) {
						throw new Error('Could not open Eiffel debugger output pipe.');
					}
					// FD 4: Debug adapter -> Eiffel application.
					const eiffelDebuggerInput = child.stdio[GOBO_DEBUG_PIPE_IN] as Writable;
					if (!eiffelDebuggerInput ) {
						throw new Error('Could not open Eiffel debugger input pipe.');;
					}
					const newDebugger = new EiffelDebugger(
						eiffelDebuggerOutput,
						eiffelDebuggerInput
					);
					eiffelDebugger = newDebugger;

					newDebugger.on('eiffelDebuggerEvent', (message: any) => {
						// Eiffel debugger event bodies should follow the DAP event schema.
						// For example: { event: "stopped", body: { reason: "breakpoint", threadId: 1 } }
						if (typeof message.event !== 'string') {
							return;
						}
						if (message.event === "started") {
							// Internal Eiffel debugger protocol event; do not forward to VS Code.
							return;
						}
						if (message.event === 'protocolError') {
							const errorMessage = message.message ?? 'Unknown Eiffel debugger protocol error.';
							const error = new Error(`Eiffel debugger protocol error: ${errorMessage}`);
							newDebugger.close(error);
							return;
						}
						if (message.event === "stopped") {
							stoppedGeneration++;
							frameIds.clear();
							variablesReferences.clear();
							locationReferences.clear();
							nextFrameId = 1;
							nextVariablesReference = 1;
							nextLocationReference = 1;
							stopped = true;
						}
						if (message.event === 'exiting') {
							applicationExiting = true;
							// Internal Eiffel debugger protocol event; do not forward to VS Code.
							return;
						}
						// Forward actual DAP events.
						sendEvent(message.event, message.body ?? {});
					});

					newDebugger.on('eiffelDebuggerProtocolWarning', (message: string) => {
						sendOutput(`Eiffel debugger protocol warning: ${message}\n`);
					});

					newDebugger.on('closed', (error: Error) => {
						if (eiffelDebugger !== newDebugger) {
							return;
						}

						eiffelDebugger = undefined;

						if (applicationExited || !isRunning() || terminated) {
							return;
						}

						if (error.message === 'Eiffel debugger protocol pipe closed.') {
							if (applicationExiting) {
								// Normal application termination.
								return;
							}

							sendOutput(
								'Eiffel debugger connection lost unexpectedly.\n',
								'stderr'
							);
						} else if (error instanceof EiffelDebuggerTimeoutError) {
							sendOutput(
								`Eiffel debugger request timed out: ${error.message}\n`,
								'stderr'
							);
						} else {
							sendOutput(
								`Eiffel debugger connection lost: ${error.message}\n`,
								'stderr'
							);
						}

						stopped = false;
						stoppedGeneration++;
						frameIds.clear();
						variablesReferences.clear();
						locationReferences.clear();
						nextFrameId = 1;
						nextVariablesReference = 1;
						nextLocationReference = 1;

						// We can no longer safely control or inspect the application.
						stop();
					});

					await eiffelDebugger.setExceptionCategories(enabledExceptionCategories);
					await eiffelDebugger.initialize();
				}
			}

			function closeDebugger(error: Error): void {
				const oldDebugger = eiffelDebugger;
				eiffelDebugger = undefined;
				oldDebugger?.abort(error);
			}

			function stop() {
				closeDebugger(new Error('Eiffel debugging session stopped.'));
				if (isRunning()) {
					child?.kill();
				}
			}

			function terminate() {
				if (terminated) {
					return;
				}
				terminated = true;
				sendEvent('terminated');
			}

			function exit(
				code: number | null,
				signal: NodeJS.Signals | null
			): void {
				finish();
				sendOutput(`\nProcess exited with code ${code}` + (signal ? ` (signal ${signal})` : '') + '\n');
				sendEvent('exited', { exitCode: code });
			}

			function finish(): void {
				if (exited) {
					return;
				}
				exited = true;
			}

			function writeInput(text: string): boolean {
				const stdin = child?.stdin;
				if (!isRunning() || !stdin || !stdin.writable) {
					return false;
				}
				stdin.write(text);
				return true;
			}

			const adapter: vscode.DebugAdapter = {
				onDidSendMessage: emitter.event,

				handleMessage(message: any) {
					if (message?.type === 'request') {
						void handleRequest(message);
					}
				},

				dispose() {
					stop();
					emitter.dispose();
				}
			};

			return new vscode.DebugAdapterInlineImplementation(adapter);
		}
	};

	context.subscriptions.push(
		vscode.debug.registerDebugAdapterDescriptorFactory('eiffel', factory)
	);
}

async function updateExceptionCategoriesInSessions(
	sessions: Set<vscode.DebugSession>,
	categories: string[]
): Promise<void> {
	for (const session of sessions) {
		try {
			await session.customRequest(
				'goboEiffel/setExceptionCategories',
				{ categories }
			);
		} catch (error) {
			void vscode.window.showErrorMessage(
				`Unable to update Eiffel exception categories: ${error}`
			);
		}
	}
}
