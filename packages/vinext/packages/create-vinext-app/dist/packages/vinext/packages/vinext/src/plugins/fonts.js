import { parseProgram } from "./ast-utils.js";
import "../server/static-file-cache.js";
import "node:fs";
//#region ../vinext/src/plugins/fonts.ts
const VIRTUAL_GOOGLE_FONTS = "virtual:vinext-google-fonts";
/**
* Safely parse a static JS object literal string into a plain object.
* Uses Vite's bundled oxc parser so no code is ever evaluated.
* Returns null if the expression contains anything dynamic (function calls,
* template literals, identifiers, computed properties, etc.).
*
* Supports: string literals, numeric literals, boolean literals,
* arrays of the above, and nested object literals.
*/
function parseStaticObjectLiteral(objectStr) {
	let ast;
	try {
		ast = parseProgram(`(${objectStr})`);
	} catch {
		return null;
	}
	const body = ast.body;
	if (body.length !== 1 || body[0].type !== "ExpressionStatement") return null;
	const expr = body[0].expression;
	if (expr.type !== "ObjectExpression") return null;
	const result = extractStaticValue(expr);
	return result === void 0 ? null : result;
}
/**
* Recursively extract a static value from an ESTree AST node.
* Returns undefined (not null) if the node contains any dynamic expression.
*
* Uses `any` for the node parameter because Rollup's internal ESTree types
* (estree.Expression, estree.ObjectExpression, etc.) aren't re-exported by Vite,
* and the recursive traversal touches many different node shapes.
*/
function extractStaticValue(node) {
	switch (node.type) {
		case "Literal": return node.value;
		case "UnaryExpression":
			if (node.operator === "-" && node.argument?.type === "Literal" && typeof node.argument.value === "number") return -node.argument.value;
			return;
		case "ArrayExpression": {
			const arr = [];
			for (const elem of node.elements) {
				if (!elem) return void 0;
				const val = extractStaticValue(elem);
				if (val === void 0) return void 0;
				arr.push(val);
			}
			return arr;
		}
		case "ObjectExpression": {
			const obj = {};
			for (const prop of node.properties) {
				if (prop.type !== "Property") return void 0;
				if (prop.computed) return void 0;
				let key;
				if (prop.key.type === "Identifier") key = prop.key.name;
				else if (prop.key.type === "Literal" && typeof prop.key.value === "string") key = prop.key.value;
				else return;
				const val = extractStaticValue(prop.value);
				if (val === void 0) return void 0;
				obj[key] = val;
			}
			return obj;
		}
		default: return;
	}
}
//#endregion
export { VIRTUAL_GOOGLE_FONTS, parseStaticObjectLiteral };
