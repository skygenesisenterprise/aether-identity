import { getAstName, parseProgram } from "./ast-utils.js";
import { magicStringTransformResult } from "./transform-result.js";
import { findAstBindingScope, walkAstScopes } from "./ast-scope.js";
import MagicString from "magic-string";
//#region src/plugins/strip-server-exports.ts
const SERVER_EXPORTS = /* @__PURE__ */ new Set([
	"getServerSideProps",
	"getStaticProps",
	"getStaticPaths",
	"unstable_getServerProps",
	"unstable_getServerSideProps",
	"unstable_getStaticProps",
	"unstable_getStaticPaths"
]);
const UNUSED_LOOP_TARGET = "({ x: 0 }).x";
const CATCH_BOUND_NAME = "\0catch-bound";
const SERVER_PROPS_SSG_CONFLICT = "You can not use getStaticProps or getStaticPaths with getServerSideProps. To use SSG, please remove getServerSideProps";
const EXPORT_ALL_IN_PAGE_ERROR = "Using `export * from '...'` in a page is disallowed. Please use `export { default } from '...'` instead.\nRead more: https://nextjs.org/docs/messages/export-all-in-page";
function hasServerExportCandidate(code) {
	for (const name of SERVER_EXPORTS) if (code.includes(name)) return true;
	return false;
}
/** Transform prefilter; must admit every module `hasExportAllCandidate` accepts */
const EXPORT_ALL_CANDIDATE_FILTER = /\bexport\s*[*/]/;
function hasExportAllCandidate(code) {
	let searchFrom = 0;
	while (searchFrom < code.length) {
		const exportStart = code.indexOf("export", searchFrom);
		if (exportStart === -1) return false;
		searchFrom = exportStart + 6;
		const previous = code.charCodeAt(exportStart - 1);
		const next = code.charCodeAt(searchFrom);
		if (previous >= 48 && previous <= 57 || previous >= 65 && previous <= 90 || previous === 95 || previous >= 97 && previous <= 122 || next >= 48 && next <= 57 || next >= 65 && next <= 90 || next === 95 || next >= 97 && next <= 122) continue;
		let position = searchFrom;
		while (position < code.length) {
			const char = code[position];
			if (/\s/.test(char)) {
				position++;
				continue;
			}
			if (char === "/" && code[position + 1] === "*") {
				const commentEnd = code.indexOf("*/", position + 2);
				if (commentEnd === -1) break;
				position = commentEnd + 2;
				continue;
			}
			if (char === "/" && code[position + 1] === "/") {
				const lineEnd = code.indexOf("\n", position + 2);
				position = lineEnd === -1 ? code.length : lineEnd + 1;
				continue;
			}
			if (char === "*") return true;
			break;
		}
	}
	return false;
}
function isInsideRanges(position, ranges) {
	return ranges.some((range) => position >= range.start && position < range.end);
}
function bindingNames(pattern) {
	if (!pattern) return [];
	if (pattern.type === "Identifier") return [pattern.name];
	if (pattern.type === "RestElement") return bindingNames(pattern.argument);
	if (pattern.type === "AssignmentPattern") return bindingNames(pattern.left);
	if (pattern.type === "ArrayPattern") return pattern.elements.flatMap((element) => bindingNames(element));
	if (pattern.type === "ObjectPattern") return pattern.properties.flatMap((property) => {
		if (property.type === "RestElement") return bindingNames(property.argument);
		return bindingNames(property.value);
	});
	return [];
}
function bindingIdentifiers(pattern) {
	if (!pattern) return [];
	if (pattern.type === "Identifier") return [pattern];
	if (pattern.type === "RestElement") return bindingIdentifiers(pattern.argument);
	if (pattern.type === "AssignmentPattern") return bindingIdentifiers(pattern.left);
	if (pattern.type === "ArrayPattern") return pattern.elements.flatMap((element) => bindingIdentifiers(element));
	if (pattern.type === "ObjectPattern") return pattern.properties.flatMap((property) => {
		if (property.type === "RestElement") return bindingIdentifiers(property.argument);
		return bindingIdentifiers(property.value);
	});
	return [];
}
function isReferenceIdentifier(node, parent) {
	if (node.type !== "Identifier" || !parent) return false;
	if ((parent.type === "FunctionDeclaration" || parent.type === "FunctionExpression" || parent.type === "ClassDeclaration" || parent.type === "ClassExpression") && parent.id === node) return false;
	if (parent.type === "VariableDeclarator" && parent.id === node) return false;
	if (parent.type === "ImportSpecifier" || parent.type === "ImportDefaultSpecifier" || parent.type === "ImportNamespaceSpecifier") return false;
	if (parent.type === "ExportSpecifier") return false;
	if (parent.type === "MemberExpression" && parent.property === node && !parent.computed) return false;
	if ((parent.type === "Property" || parent.type === "MethodDefinition" || parent.type === "PropertyDefinition" || parent.type === "AccessorProperty" || parent.type === "ImportAttribute") && parent.key === node && !parent.computed && !(parent.type === "Property" && parent.shorthand)) return false;
	if (parent.type === "MetaProperty") return false;
	if ((parent.type === "LabeledStatement" || parent.type === "BreakStatement" || parent.type === "ContinueStatement") && parent.label === node) return false;
	const parameters = "params" in parent ? parent.params : void 0;
	if (Array.isArray(parameters) && parameters.includes(node)) return false;
	if (parent.type === "CatchClause" && parent.param === node) return false;
	return true;
}
function walkAstWithAncestors(node, visit, parent, ancestors = []) {
	if (!node || typeof node !== "object") return;
	if (Array.isArray(node)) {
		for (const child of node) walkAstWithAncestors(child, visit, parent, ancestors);
		return;
	}
	const current = node;
	if (typeof current.type !== "string") return;
	visit(current, parent, ancestors);
	const childAncestors = [...ancestors, current];
	for (const [key, value] of Object.entries(current)) {
		if (key === "parent" || key === "loc" || key === "start" || key === "end") continue;
		if (Array.isArray(value)) for (const child of value) walkAstWithAncestors(child, visit, current, childAncestors);
		else if (value && typeof value === "object") walkAstWithAncestors(value, visit, current, childAncestors);
	}
}
function renderImportDeclaration(code, statement, removed) {
	const kept = statement.specifiers.filter((specifier) => !removed.has(specifier));
	if (kept.length === 0) return "";
	const defaultSpecifier = kept.find((specifier) => specifier.type === "ImportDefaultSpecifier");
	const namespaceSpecifier = kept.find((specifier) => specifier.type === "ImportNamespaceSpecifier");
	const namedSpecifiers = kept.filter((specifier) => specifier.type === "ImportSpecifier");
	const clauses = [];
	if (defaultSpecifier) clauses.push(code.slice(defaultSpecifier.start, defaultSpecifier.end));
	if (namespaceSpecifier) clauses.push(code.slice(namespaceSpecifier.start, namespaceSpecifier.end));
	if (namedSpecifiers.length > 0) clauses.push(`{ ${namedSpecifiers.map((specifier) => code.slice(specifier.start, specifier.end)).join(", ")} }`);
	return `import ${clauses.join(", ")} from ${code.slice(statement.source.start, statement.end)}`;
}
function renderExportDeclaration(code, statement, removed) {
	const kept = statement.specifiers.filter((specifier) => !removed.has(specifier));
	if (kept.length === 0) return "";
	return `export { ${kept.map((specifier) => code.slice(specifier.start, specifier.end)).join(", ")} }${statement.source ? ` from ${code.slice(statement.source.start, statement.end)}` : ";"}`;
}
/**
* Render a binding or assignment pattern without the removed names. `slice`
* copies kept subexpressions (defaults, computed keys) so callers can apply
* edits nested inside them.
*/
function renderBindingPattern(slice, pattern, removedNames) {
	if (pattern.type === "Identifier") return removedNames.has(pattern.name) ? null : pattern.name;
	if (pattern.type === "MemberExpression") {
		const root = assignmentTargetIdentifiers(pattern)[0];
		return root && removedNames.has(root.name) ? null : slice(pattern.start, pattern.end);
	}
	if (pattern.type === "RestElement") {
		const argument = renderBindingPattern(slice, pattern.argument, removedNames);
		return argument ? `...${argument}` : null;
	}
	if (pattern.type === "AssignmentPattern") {
		const left = renderBindingPattern(slice, pattern.left, removedNames);
		return left ? `${left} = ${slice(pattern.right.start, pattern.right.end)}` : null;
	}
	if (pattern.type === "ObjectPattern") {
		const properties = pattern.properties.flatMap((property) => {
			if (property.type === "RestElement") {
				const rendered = renderBindingPattern(slice, property, removedNames);
				return rendered ? [rendered] : [];
			}
			const value = renderBindingPattern(slice, property.value, removedNames);
			if (!value) return [];
			if (property.shorthand && property.value.type === "Identifier") return [value];
			const key = slice(property.key.start, property.key.end);
			return [`${property.computed ? `[${key}]` : key}: ${value}`];
		});
		return properties.length > 0 ? `{ ${properties.join(", ")} }` : null;
	}
	if (pattern.type === "ArrayPattern") {
		const elements = pattern.elements.map((element) => element ? renderBindingPattern(slice, element, removedNames) : null);
		while (elements.length > 0 && elements.at(-1) === null) elements.pop();
		return elements.length > 0 ? `[${elements.map((element) => element ?? "").join(", ")}]` : null;
	}
	return slice(pattern.start, pattern.end);
}
/** Edits pointing a loop head's removed targets at `UNUSED_LOOP_TARGET`. */
function throwawayTargetEdits(pattern, removedNames) {
	if (pattern.type === "Identifier" || pattern.type === "MemberExpression") {
		const root = assignmentTargetIdentifiers(pattern)[0];
		return root && removedNames.has(root.name) ? [{
			start: pattern.start,
			end: pattern.end,
			replacement: UNUSED_LOOP_TARGET
		}] : [];
	}
	if (pattern.type === "RestElement") return throwawayTargetEdits(pattern.argument, removedNames);
	if (pattern.type === "AssignmentPattern") return throwawayTargetEdits(pattern.left, removedNames);
	if (pattern.type === "ArrayPattern") return pattern.elements.flatMap((element) => element ? throwawayTargetEdits(element, removedNames) : []);
	if (pattern.type === "ObjectPattern") return pattern.properties.flatMap((property) => {
		if (property.type === "RestElement") return throwawayTargetEdits(property, removedNames);
		const edits = throwawayTargetEdits(property.value, removedNames);
		if (!property.shorthand) return edits;
		return edits.map((edit) => ({
			...edit,
			replacement: `${property.key.name}: ${UNUSED_LOOP_TARGET}`
		}));
	});
	return [];
}
/** Pattern parts `renderBindingPattern` drops, including their defaults and keys. */
function prunedPatternParts(pattern, removedNames) {
	const isPruned = (part) => renderBindingPattern((start, end) => "".padEnd(end - start), part, removedNames) === null;
	if (isPruned(pattern)) return [pattern];
	if (pattern.type === "AssignmentPattern") return prunedPatternParts(pattern.left, removedNames);
	if (pattern.type === "RestElement") return prunedPatternParts(pattern.argument, removedNames);
	if (pattern.type === "ArrayPattern") return pattern.elements.flatMap((element) => element ? prunedPatternParts(element, removedNames) : []);
	if (pattern.type === "ObjectPattern") return pattern.properties.flatMap((property) => {
		if (property.type === "RestElement") return prunedPatternParts(property, removedNames);
		return isPruned(property.value) ? [property] : prunedPatternParts(property.value, removedNames);
	});
	return [];
}
/** Identifiers an assignment target writes: pattern bindings and member roots. */
function assignmentTargetIdentifiers(node) {
	if (!node) return [];
	if (node.type === "Identifier") return [node];
	if (node.type === "MemberExpression") return assignmentTargetIdentifiers(node.object);
	if (node.type === "RestElement") return assignmentTargetIdentifiers(node.argument);
	if (node.type === "AssignmentPattern") return assignmentTargetIdentifiers(node.left);
	if (node.type === "ArrayPattern") return node.elements.flatMap((element) => assignmentTargetIdentifiers(element));
	if (node.type === "ObjectPattern") return node.properties.flatMap((property) => assignmentTargetIdentifiers(property.type === "RestElement" ? property.argument : property.value));
	return [];
}
function isAssignmentTargetIdentifier(node, left) {
	return assignmentTargetIdentifiers(left).some((identifier) => identifier.start === node.start);
}
function validatePageExports(code) {
	if (!hasExportAllCandidate(code)) return;
	let ast;
	try {
		ast = parseProgram(code);
	} catch {
		return;
	}
	if (ast.body.some((statement) => statement.type === "ExportAllDeclaration")) throw new Error(EXPORT_ALL_IN_PAGE_ERROR);
}
/**
* Strip server-only Pages Router data-fetching exports and their unique
* dependency graph from browser bundles.
*
* Ported from Next.js:
* - test/unit/babel-plugin-next-ssg-transform.test.ts
* - crates/next-custom-transforms/src/transforms/strip_page_exports.rs
*/
function stripServerExports(code) {
	if (!hasServerExportCandidate(code) && !hasExportAllCandidate(code)) return null;
	let ast;
	try {
		ast = parseProgram(code);
	} catch {
		return null;
	}
	const statements = ast.body;
	validatePageExports(code);
	const edits = [];
	const deadRanges = [];
	const deadRangeKeys = /* @__PURE__ */ new Set();
	const addDeadRange = (range) => {
		const key = `${range.start}:${range.end}`;
		if (deadRangeKeys.has(key)) return false;
		deadRangeKeys.add(key);
		deadRanges.push(range);
		return true;
	};
	const forcedBindings = /* @__PURE__ */ new Set();
	const candidateBindings = /* @__PURE__ */ new Set();
	const bindings = /* @__PURE__ */ new Map();
	const redeclarations = [];
	const loopHeadDeclarations = /* @__PURE__ */ new Set();
	const catchBoundNames = /* @__PURE__ */ new Map();
	const iterationHeadDeclarators = /* @__PURE__ */ new Set();
	const removedNamesFor = (declarator) => {
		const catchBound = catchBoundNames.get(declarator);
		const iterationHead = iterationHeadDeclarators.has(declarator);
		if (!catchBound && !iterationHead) return deadBindings;
		return new Set([...deadBindings].filter((name) => !catchBound?.has(name) && (!iterationHead || forcedBindings.has(name) || candidateBindings.has(name))));
	};
	const iterationHeadDeclarations = /* @__PURE__ */ new Set();
	const declarationsOf = (name) => {
		const binding = bindings.get(name);
		return [...binding ? [binding] : [], ...redeclarations.filter((redeclaration) => redeclaration.name === name)];
	};
	const renderEdit = (edit) => typeof edit.replacement === "function" ? edit.replacement() : edit.replacement;
	const renderRange = (start, end) => {
		const nested = [...new Map(edits.filter((edit) => edit.start >= start && edit.end <= end).map((edit) => [`${edit.start}:${edit.end}`, edit])).values()].sort((left, right) => left.start - right.start || right.end - left.end);
		let rendered = "";
		let cursor = start;
		for (const edit of nested) {
			if (edit.start < cursor) continue;
			rendered += code.slice(cursor, edit.start) + renderEdit(edit);
			cursor = edit.end;
		}
		return rendered + code.slice(cursor, end);
	};
	const bindingPositions = /* @__PURE__ */ new Set();
	const references = /* @__PURE__ */ new Map();
	const memberTargetReads = /* @__PURE__ */ new Map();
	const exportSpecifierRemovals = /* @__PURE__ */ new Map();
	const variableRemovals = /* @__PURE__ */ new Map();
	const importRemovals = /* @__PURE__ */ new Map();
	const assignments = [];
	const rewrittenAssignments = /* @__PURE__ */ new Map();
	for (const statement of statements) {
		const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
		if (declaration?.type === "FunctionDeclaration" && declaration.id) {
			bindingPositions.add(declaration.id.start);
			bindings.set(declaration.id.name, {
				name: declaration.id.name,
				node: declaration,
				parent: statement,
				kind: "function",
				implementation: declaration,
				declaredNames: [declaration.id.name]
			});
		} else if (declaration?.type === "ClassDeclaration" && declaration.id) {
			bindingPositions.add(declaration.id.start);
			bindings.set(declaration.id.name, {
				name: declaration.id.name,
				node: declaration,
				parent: statement,
				kind: "class",
				implementation: declaration,
				declaredNames: [declaration.id.name]
			});
		} else if (declaration?.type === "VariableDeclaration") for (const declarator of declaration.declarations) {
			const declaredNames = bindingNames(declarator.id);
			for (const identifier of bindingIdentifiers(declarator.id)) bindingPositions.add(identifier.start);
			for (const name of declaredNames) bindings.set(name, {
				name,
				node: declarator,
				parent: declaration,
				kind: "variable",
				implementation: declarator.init ?? declarator,
				declaredNames
			});
		}
		else if (statement.type === "ImportDeclaration") for (const specifier of statement.specifiers) {
			const name = getAstName(specifier.local);
			if (!name) continue;
			bindingPositions.add(specifier.local.start);
			bindings.set(name, {
				name,
				node: specifier,
				parent: statement,
				kind: "import",
				implementation: specifier,
				declaredNames: [name]
			});
		}
	}
	const localIdentifiers = /* @__PURE__ */ new Set();
	walkAstScopes(ast, (node, scope) => {
		if (node.type !== "Identifier") return;
		if (findAstBindingScope(scope, node.name)?.parent) localIdentifiers.add(node.start);
	});
	const isLocal = (identifier) => localIdentifiers.has(identifier.start);
	walkAstWithAncestors(ast.body, (node, parent, ancestors = []) => {
		if (node.type === "VariableDeclarator" && parent?.type === "VariableDeclaration") {
			const varScope = parent.kind === "var" ? [...ancestors].reverse().find((ancestor) => [
				"FunctionDeclaration",
				"FunctionExpression",
				"ArrowFunctionExpression",
				"StaticBlock"
			].includes(ancestor.type)) : void 0;
			const owner = ancestors.at(-2);
			if (parent.kind === "var" && !varScope && owner && owner.type !== "ExportNamedDeclaration") {
				if (owner.init === parent || owner.left === parent) loopHeadDeclarations.add(parent);
				if (owner.left === parent) {
					iterationHeadDeclarations.add(parent);
					iterationHeadDeclarators.add(node);
				}
				const identifiers = bindingIdentifiers(node.id);
				for (const identifier of identifiers) bindingPositions.add(identifier.start);
				const catchBound = new Set(identifiers.filter((identifier) => isLocal(identifier)).map((identifier) => identifier.name));
				if (catchBound.size > 0) catchBoundNames.set(node, catchBound);
				const declaredNames = identifiers.map((identifier) => catchBound.has(identifier.name) ? CATCH_BOUND_NAME : identifier.name);
				for (const identifier of identifiers) {
					const name = identifier.name;
					if (catchBound.has(name)) continue;
					const binding = {
						name,
						node,
						parent,
						kind: "variable",
						implementation: iterationHeadDeclarators.has(node) ? identifier : node.init ?? node,
						declaredNames
					};
					if (bindings.has(name)) redeclarations.push(binding);
					else bindings.set(name, binding);
				}
			}
		}
	});
	walkAstWithAncestors(ast.body, (node, parent, ancestors = []) => {
		if (node.type === "AssignmentExpression") {
			const names = assignmentTargetIdentifiers(node.left).filter((identifier) => !isLocal(identifier)).map((identifier) => identifier.name);
			if (names.length > 0) {
				const statement = parent?.type === "ExpressionStatement" && parent.expression === node ? parent : void 0;
				assignments.push({
					expression: node,
					statement,
					topLevel: statement !== void 0 && ancestors.length === 1,
					bindingNames: names
				});
			}
			return;
		}
		if (node.type === "ForInStatement" || node.type === "ForOfStatement") {
			const left = node.left;
			const names = (left.type === "VariableDeclaration" ? bindingIdentifiers(left.declarations[0]?.id) : assignmentTargetIdentifiers(left)).filter((identifier) => !isLocal(identifier)).map((identifier) => identifier.name);
			if (names.length > 0) assignments.push({
				expression: node,
				statement: node,
				topLevel: ancestors.length === 0,
				bindingNames: names,
				loop: true
			});
			return;
		}
		if (!isReferenceIdentifier(node, parent)) return;
		if (bindingPositions.has(node.start)) return;
		if (isLocal(node)) return;
		const writer = [...ancestors].reverse().find((ancestor) => ancestor.type === "AssignmentExpression" || (ancestor.type === "ForInStatement" || ancestor.type === "ForOfStatement") && node.start >= ancestor.left.start && node.end <= ancestor.left.end);
		if (writer && isAssignmentTargetIdentifier(node, writer.left)) {
			const left = writer.left;
			if (node !== left && !bindingIdentifiers(left).some((target) => target.start === node.start) && !(writer.type === "AssignmentExpression" && left.type === "MemberExpression")) {
				const positions = memberTargetReads.get(node.name) ?? [];
				positions.push(node.start);
				memberTargetReads.set(node.name, positions);
			}
			return;
		}
		const positions = references.get(node.name) ?? [];
		positions.push(node.start);
		references.set(node.name, positions);
	});
	let hasServerProps = false;
	let hasStaticProps = false;
	const noteDataExport = (name) => {
		if (name === "getServerSideProps") hasServerProps = true;
		else hasStaticProps = true;
		if (hasServerProps && hasStaticProps) throw new Error(SERVER_PROPS_SSG_CONFLICT);
	};
	for (const statement of statements) {
		if (statement.type !== "ExportNamedDeclaration") continue;
		if (statement.declaration?.type === "FunctionDeclaration" && statement.declaration.id) {
			const name = statement.declaration.id.name;
			if (SERVER_EXPORTS.has(name)) {
				noteDataExport(name);
				forcedBindings.add(name);
				addDeadRange(statement.declaration);
				edits.push({
					start: statement.start,
					end: statement.end,
					replacement: ""
				});
			}
			continue;
		}
		if (statement.declaration?.type === "VariableDeclaration") {
			for (const declarator of statement.declaration.declarations) for (const name of bindingNames(declarator.id)) {
				if (!SERVER_EXPORTS.has(name)) continue;
				noteDataExport(name);
				forcedBindings.add(name);
				if (declarator.init) addDeadRange(declarator.init);
				const removals = variableRemovals.get(statement.declaration) ?? /* @__PURE__ */ new Set();
				removals.add(declarator);
				variableRemovals.set(statement.declaration, removals);
			}
			continue;
		}
		const removed = /* @__PURE__ */ new Set();
		for (const specifier of statement.specifiers) {
			const exportedName = getAstName(specifier.exported);
			if (exportedName && SERVER_EXPORTS.has(exportedName)) {
				noteDataExport(exportedName);
				removed.add(specifier);
				if (!statement.source) {
					const localName = getAstName(specifier.local);
					if (localName) candidateBindings.add(localName);
				}
			} else if (!statement.source) {
				const localName = getAstName(specifier.local);
				if (localName) {
					const positions = references.get(localName) ?? [];
					positions.push(specifier.local.start);
					references.set(localName, positions);
				}
			}
		}
		if (removed.size > 0) exportSpecifierRemovals.set(statement, removed);
	}
	const deadBindings = /* @__PURE__ */ new Set();
	let changed = true;
	while (changed) {
		changed = false;
		for (const { expression, statement, topLevel, bindingNames: names, loop } of assignments) {
			const removableNames = new Set(names.filter((name) => forcedBindings.has(name) || deadBindings.has(name)));
			if (removableNames.size === 0) continue;
			if ((rewrittenAssignments.get(expression) ?? 0) >= removableNames.size) continue;
			rewrittenAssignments.set(expression, removableNames.size);
			if (loop) {
				const head = expression.left;
				const pattern = head.type === "VariableDeclaration" ? head.declarations[0].id : head;
				if (![...removableNames].some((name) => forcedBindings.has(name) || candidateBindings.has(name))) {
					if (head.type !== "VariableDeclaration") edits.push(...throwawayTargetEdits(head, removableNames));
					continue;
				}
				const prunedNames = head.type === "VariableDeclaration" ? new Set([...removableNames].filter((name) => forcedBindings.has(name) || candidateBindings.has(name))) : removableNames;
				if (renderBindingPattern((start, end) => code.slice(start, end), pattern, prunedNames)) {
					for (const part of prunedPatternParts(pattern, prunedNames)) if (addDeadRange(part)) changed = true;
					if (head.type !== "VariableDeclaration") edits.push({
						start: head.start,
						end: head.end,
						replacement: () => renderBindingPattern(renderRange, head, removableNames)
					});
					continue;
				}
				edits.push({
					start: expression.start,
					end: expression.end,
					replacement: topLevel ? "" : ";"
				});
				if (addDeadRange(expression)) changed = true;
				continue;
			}
			const left = expression.left;
			const renderedLeft = left.type === "ArrayPattern" || left.type === "ObjectPattern" ? renderBindingPattern((start, end) => code.slice(start, end), left, removableNames) : null;
			const right = expression.right;
			const renderRight = () => renderRange(right.start, right.end);
			const target = statement ?? expression;
			if (renderedLeft) {
				for (const part of prunedPatternParts(left, removableNames)) if (addDeadRange(part)) changed = true;
				edits.push({
					start: target.start,
					end: target.end,
					replacement: () => {
						const assignment = `${renderBindingPattern(renderRange, left, removableNames)} ${expression.operator} ${renderRight()}`;
						if (!statement) return `(${assignment})`;
						return left.type === "ObjectPattern" ? `(${assignment});` : `${assignment};`;
					}
				});
				continue;
			}
			if (!statement && ![...removableNames].some((name) => forcedBindings.has(name) || candidateBindings.has(name))) {
				edits.push({
					start: target.start,
					end: target.end,
					replacement: () => `(${renderRight()})`
				});
				continue;
			}
			edits.push({
				start: target.start,
				end: target.end,
				replacement: statement ? topLevel ? "" : ";" : "void 0"
			});
			if (addDeadRange(target)) changed = true;
		}
		const removableBindings = /* @__PURE__ */ new Set();
		for (const [name] of bindings) if (forcedBindings.has(name) || candidateBindings.has(name) || (references.get(name) ?? []).some((position) => isInsideRanges(position, deadRanges))) removableBindings.add(name);
		const removableImplementations = (names, { shared }) => [...names].flatMap((name) => declarationsOf(name).filter((binding) => shared || binding.declaredNames.every((declared) => names.has(declared))).map((binding) => binding.implementation));
		let closureChanged = true;
		while (closureChanged) {
			closureChanged = false;
			const implementations = removableImplementations(removableBindings, { shared: true });
			for (const [name] of bindings) {
				if (removableBindings.has(name)) continue;
				if ((references.get(name) ?? []).some((position) => isInsideRanges(position, implementations))) {
					removableBindings.add(name);
					closureChanged = true;
				}
			}
		}
		let pruneChanged = true;
		while (pruneChanged) {
			pruneChanged = false;
			const implementations = removableImplementations(removableBindings, { shared: false });
			for (const name of removableBindings) {
				if (forcedBindings.has(name)) continue;
				const isLive = (position) => !isInsideRanges(position, deadRanges) && !isInsideRanges(position, implementations);
				if ((references.get(name) ?? []).some(isLive) || !candidateBindings.has(name) && (memberTargetReads.get(name) ?? []).some(isLive)) {
					removableBindings.delete(name);
					pruneChanged = true;
				}
			}
		}
		for (const name of removableBindings) {
			if (deadBindings.has(name)) continue;
			const binding = bindings.get(name);
			if (!binding) continue;
			deadBindings.add(name);
			changed = true;
			if (binding.kind === "function" || binding.kind === "class") addDeadRange(binding.implementation);
		}
		for (const binding of /* @__PURE__ */ new Set([...bindings.values(), ...redeclarations])) {
			if (binding.kind !== "variable") continue;
			const removedNames = removedNamesFor(binding.node);
			if (!binding.declaredNames.every((name) => removedNames.has(name))) {
				for (const part of prunedPatternParts(binding.node.id, removedNames)) if (addDeadRange(part)) changed = true;
				continue;
			}
			if (addDeadRange(binding.implementation)) changed = true;
		}
	}
	for (const binding of [...deadBindings].flatMap(declarationsOf)) {
		const name = binding.name;
		if (forcedBindings.has(name)) {
			if ((binding.kind === "function" || binding.kind === "class") && binding.parent.type !== "ExportNamedDeclaration") edits.push({
				start: binding.node.start,
				end: binding.node.end,
				replacement: binding.kind === "function" ? `function ${name}() {}` : `class ${name} {}`
			});
			else if (binding.kind === "variable" && binding.parent.type !== "ExportNamedDeclaration") {
				const removals = variableRemovals.get(binding.parent) ?? /* @__PURE__ */ new Set();
				removals.add(binding.node);
				variableRemovals.set(binding.parent, removals);
			} else if (binding.kind === "import") {
				const removals = importRemovals.get(binding.parent) ?? /* @__PURE__ */ new Set();
				removals.add(binding.node);
				importRemovals.set(binding.parent, removals);
			}
			continue;
		}
		if (binding.kind === "import") {
			const removals = importRemovals.get(binding.parent) ?? /* @__PURE__ */ new Set();
			removals.add(binding.node);
			importRemovals.set(binding.parent, removals);
		} else if (binding.kind === "variable") {
			const removals = variableRemovals.get(binding.parent) ?? /* @__PURE__ */ new Set();
			removals.add(binding.node);
			variableRemovals.set(binding.parent, removals);
		} else edits.push({
			start: binding.parent.start,
			end: binding.parent.end,
			replacement: ""
		});
	}
	for (const [statement, removed] of exportSpecifierRemovals) edits.push({
		start: statement.start,
		end: statement.end,
		replacement: renderExportDeclaration(code, statement, removed)
	});
	for (const [declaration, removed] of variableRemovals) {
		const exportStatement = statements.find((statement) => statement.type === "ExportNamedDeclaration" && statement.declaration === declaration);
		edits.push({
			start: exportStatement?.start ?? declaration.start,
			end: declaration.end,
			replacement: () => {
				const rendered = declaration.declarations.flatMap((declarator) => {
					if (!removed.has(declarator)) return [renderRange(declarator.start, declarator.end)];
					const pattern = renderBindingPattern(renderRange, declarator.id, removedNamesFor(declarator));
					if (!pattern) return [];
					return [`${pattern}${declarator.init ? ` = ${renderRange(declarator.init.start, declarator.init.end)}` : ""}`];
				});
				if (rendered.length > 0) {
					const terminator = loopHeadDeclarations.has(declaration) ? "" : ";";
					return `${exportStatement ? "export " : ""}${declaration.kind} ${rendered.join(", ")}${terminator}`;
				}
				if (iterationHeadDeclarations.has(declaration)) return UNUSED_LOOP_TARGET;
				return exportStatement || statements.includes(declaration) || loopHeadDeclarations.has(declaration) ? "" : ";";
			}
		});
	}
	for (const [statement, removed] of importRemovals) edits.push({
		start: statement.start,
		end: statement.end,
		replacement: renderImportDeclaration(code, statement, removed)
	});
	if (edits.length === 0) return null;
	const string = new MagicString(code);
	const uniqueEdits = [...new Map(edits.map((edit) => [`${edit.start}:${edit.end}`, edit])).values()].sort((left, right) => left.start - right.start || right.end - left.end);
	let lastEnd = Number.NEGATIVE_INFINITY;
	for (const edit of uniqueEdits) {
		if (edit.start < lastEnd) continue;
		string.overwrite(edit.start, edit.end, renderEdit(edit));
		lastEnd = edit.end;
	}
	return magicStringTransformResult(string);
}
//#endregion
export { EXPORT_ALL_CANDIDATE_FILTER, hasExportAllCandidate, hasServerExportCandidate, stripServerExports, validatePageExports };
