import { collectBindingNames, forEachAstChild } from "./ast-utils.js";
//#region src/plugins/ast-scope.ts
function createAstScope(parent) {
	return {
		parent,
		bindings: /* @__PURE__ */ new Set()
	};
}
function hasAstBinding(scope, name) {
	for (let current = scope; current; current = current.parent) if (current.bindings.has(name)) return true;
	return false;
}
function isFunctionNode(node) {
	return node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression";
}
function collectDirectScopeBindings(node, scope, onVariableDeclarator) {
	const statements = node.type === "Program" || node.type === "BlockStatement" || node.type === "StaticBlock" || node.type === "TSModuleBlock" ? node.body : node.type === "SwitchCase" ? node.consequent : [];
	for (const statement of statements) {
		const declaration = statement.type === "ExportNamedDeclaration" || statement.type === "ExportDefaultDeclaration" ? statement.declaration : statement;
		if (!declaration) continue;
		if (declaration.type === "ImportDeclaration") {
			if (declaration.importKind === "type") continue;
			for (const specifier of declaration.specifiers) if (specifier.type !== "ImportSpecifier" || specifier.importKind !== "type") collectBindingNames(specifier.local, scope.bindings);
		} else if (declaration.type === "TSImportEqualsDeclaration" && declaration.importKind !== "type") collectBindingNames(declaration.id, scope.bindings);
		else if (declaration.type === "VariableDeclaration" && declaration.declare !== true) for (const declarator of declaration.declarations) {
			if (declaration.kind !== "var") collectBindingNames(declarator.id, scope.bindings);
			onVariableDeclarator?.(declaration, declarator);
		}
		else if ((declaration.type === "FunctionDeclaration" || declaration.type === "ClassDeclaration") && declaration.declare !== true) collectBindingNames(declaration.id, scope.bindings);
		else if ((declaration.type === "TSEnumDeclaration" || declaration.type === "TSModuleDeclaration") && declaration.declare !== true) collectBindingNames(declaration.id, scope.bindings);
	}
}
function collectLoopScopeBindings(node, scope, onVariableDeclarator) {
	const declarationValue = node.type === "ForStatement" ? node.init : node.left;
	if (!declarationValue || declarationValue.type !== "VariableDeclaration" || declarationValue.declare === true) return;
	for (const declarator of declarationValue.declarations) {
		if (declarationValue.kind !== "var") collectBindingNames(declarator.id, scope.bindings);
		onVariableDeclarator?.(declarationValue, declarator);
	}
}
function collectSwitchScopeBindings(node, scope, onVariableDeclarator) {
	for (const switchCase of node.cases) collectDirectScopeBindings(switchCase, scope, onVariableDeclarator);
}
function collectVarScopeBindings(node, scope, root = true) {
	if (!root && (isFunctionNode(node) || node.type === "StaticBlock" || node.type === "TSModuleBlock")) return;
	if (node.type === "VariableDeclaration" && node.kind === "var" && node.declare !== true) for (const declarator of node.declarations) collectBindingNames(declarator.id, scope.bindings);
	forEachAstChild(node, (child) => collectVarScopeBindings(child, scope, false));
}
/** The nearest scope declaring `name`, or `null` for an unbound (global) name. */
function findAstBindingScope(scope, name) {
	for (let current = scope; current; current = current.parent) if (current.bindings.has(name)) return current;
	return null;
}
/**
* Visit every node with the scope it is evaluated in. The root scope holds the
* program's own bindings, including every `var` outside a function.
*/
function walkAstScopes(root, visitor) {
	const rootScope = createAstScope(null);
	collectDirectScopeBindings(root, rootScope);
	collectVarScopeBindings(root, rootScope);
	function visit(node, parentScope) {
		visitor(node, parentScope);
		let scope = parentScope;
		if (isFunctionNode(node)) {
			const parameterScope = createAstScope(parentScope);
			if (node.type === "FunctionExpression") collectBindingNames(node.id, parameterScope.bindings);
			for (const parameter of node.params) collectBindingNames(parameter, parameterScope.bindings);
			if (node.id) visit(node.id, node.type === "FunctionExpression" ? parameterScope : parentScope);
			for (const parameter of node.params) visit(parameter, parameterScope);
			if (!node.body) return;
			const bodyScope = createAstScope(parameterScope);
			collectDirectScopeBindings(node.body, bodyScope);
			collectVarScopeBindings(node.body, bodyScope);
			if (node.body.type === "BlockStatement") for (const statement of node.body.body) visit(statement, bodyScope);
			else visit(node.body, bodyScope);
			return;
		}
		if (node.type === "SwitchStatement") {
			visit(node.discriminant, parentScope);
			const switchScope = createAstScope(parentScope);
			collectSwitchScopeBindings(node, switchScope);
			for (const switchCase of node.cases) visit(switchCase, switchScope);
			return;
		}
		if (node.type === "BlockStatement" || node.type === "StaticBlock" || node.type === "TSModuleBlock") {
			scope = createAstScope(parentScope);
			collectDirectScopeBindings(node, scope);
			if (node.type === "StaticBlock" || node.type === "TSModuleBlock") collectVarScopeBindings(node, scope);
		} else if (node.type === "CatchClause") {
			scope = createAstScope(parentScope);
			collectBindingNames(node.param, scope.bindings);
		} else if (node.type === "ForStatement" || node.type === "ForInStatement" || node.type === "ForOfStatement") {
			scope = createAstScope(parentScope);
			collectLoopScopeBindings(node, scope);
		} else if (node.type === "ClassExpression" && node.id) {
			scope = createAstScope(parentScope);
			collectBindingNames(node.id, scope.bindings);
		}
		forEachAstChild(node, (child) => visit(child, scope));
	}
	for (const statement of root.body) visit(statement, rootScope);
	return rootScope;
}
//#endregion
export { collectDirectScopeBindings, collectLoopScopeBindings, collectSwitchScopeBindings, collectVarScopeBindings, createAstScope, findAstBindingScope, hasAstBinding, isFunctionNode, walkAstScopes };
