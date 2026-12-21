import { __commonJSMin } from "../../../../../../_virtual/_rolldown/runtime.js";
import { require_merge_exports } from "../lib/helpers/merge-exports.js";
import { require_internal } from "./internal.js";
import { require_utf32 } from "./utf32.js";
import { require_utf16 } from "./utf16.js";
import { require_utf7 } from "./utf7.js";
import { require_sbcs_codec } from "./sbcs-codec.js";
import { require_sbcs_data } from "./sbcs-data.js";
import { require_sbcs_data_generated } from "./sbcs-data-generated.js";
import { require_dbcs_codec } from "./dbcs-codec.js";
import { require_dbcs_data } from "./dbcs-data.js";
//#region ../../../../node_modules/.pnpm/iconv-lite@0.7.3/node_modules/iconv-lite/encodings/index.js
var require_encodings = /* @__PURE__ */ __commonJSMin(((exports) => {
	var mergeModules = require_merge_exports();
	var modules = [
		require_internal(),
		require_utf32(),
		require_utf16(),
		require_utf7(),
		require_sbcs_codec(),
		require_sbcs_data(),
		require_sbcs_data_generated(),
		require_dbcs_codec(),
		require_dbcs_data()
	];
	for (var i = 0; i < modules.length; i++) {
		var module = modules[i];
		mergeModules(exports, module);
	}
}));
//#endregion
export default require_encodings();
export { require_encodings };
