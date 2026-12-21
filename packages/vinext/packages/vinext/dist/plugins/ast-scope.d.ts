import { ESTree } from "vite";
//#region src/plugins/ast-scope.d.ts
export type AstScope = {
  parent: AstScope | null;
  bindings: Set<string>;
};
export declare function createAstScope<T extends AstScope>(parent: T | null): AstScope;
export declare function hasAstBinding(scope: AstScope, name: string): boolean;
export declare function isFunctionNode(node: ESTree.Node): node is ESTree.Function | ESTree.ArrowFunctionExpression;
export declare function collectDirectScopeBindings(node: ESTree.Node, scope: AstScope, onVariableDeclarator?: (declaration: ESTree.VariableDeclaration, declarator: ESTree.VariableDeclarator) => void): void;
export declare function collectLoopScopeBindings(node: ESTree.ForStatement | ESTree.ForInStatement | ESTree.ForOfStatement, scope: AstScope, onVariableDeclarator?: (declaration: ESTree.VariableDeclaration, declarator: ESTree.VariableDeclarator) => void): void;
export declare function collectSwitchScopeBindings(node: ESTree.SwitchStatement, scope: AstScope, onVariableDeclarator?: (declaration: ESTree.VariableDeclaration, declarator: ESTree.VariableDeclarator) => void): void;
export declare function collectVarScopeBindings(node: ESTree.Node, scope: AstScope, root?: boolean): void;
/** The nearest scope declaring `name`, or `null` for an unbound (global) name. */
export declare function findAstBindingScope(scope: AstScope, name: string): AstScope | null;
/**
 * Visit every node with the scope it is evaluated in. The root scope holds the
 * program's own bindings, including every `var` outside a function.
 */
export declare function walkAstScopes(root: ESTree.Program, visitor: (node: ESTree.Node, scope: AstScope) => void): AstScope;
//#endregion