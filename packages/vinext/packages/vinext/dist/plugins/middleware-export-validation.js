import { getAstName, parseProgram, scriptParserLanguage } from "./ast-utils.js";
import { createMiddlewareMissingExportError } from "../server/middleware-runtime.js";
//#region src/plugins/middleware-export-validation.ts
function hasValidMiddlewareModuleExport(source, id, isProxy) {
	const ast = parseProgram(source, { lang: scriptParserLanguage(id) ?? "jsx" });
	const expectedExport = isProxy ? "proxy" : "middleware";
	for (const statement of ast.body) {
		if (statement.type === "ExportDefaultDeclaration") return true;
		if (statement.type !== "ExportNamedDeclaration") continue;
		const declaration = statement.declaration;
		if (declaration?.type === "FunctionDeclaration" && getAstName(declaration.id) === expectedExport) return true;
		if (declaration?.type === "VariableDeclaration") {
			for (const declarator of declaration.declarations) if (getAstName(declarator.id) === expectedExport) return true;
		}
		for (const specifier of statement.specifiers) if (getAstName(specifier.exported) === expectedExport) return true;
	}
	return false;
}
function validateMiddlewareModuleExports(source, id, filePath, isProxy) {
	if (!hasValidMiddlewareModuleExport(source, id, isProxy)) throw createMiddlewareMissingExportError(filePath, isProxy);
}
//#endregion
export { hasValidMiddlewareModuleExport, validateMiddlewareModuleExports };
