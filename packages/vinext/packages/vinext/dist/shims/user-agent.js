import { UAParser } from "../deps/.pnpm/ua-parser-js@2.0.11/deps/ua-parser-js/src/main/ua-parser.js";
//#region src/shims/user-agent.ts
const BOT_PATTERN = /Googlebot|Mediapartners-Google|AdsBot-Google|googleweblight|Storebot-Google|Google-PageRenderer|Google-InspectionTool|Bingbot|BingPreview|Slurp|DuckDuckBot|baiduspider|yandex|sogou|LinkedInBot|bitlybot|tumblr|vkShare|quora link preview|facebookexternalhit|facebookcatalog|Twitterbot|applebot|redditbot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|ia_archiver|GPTBot/i;
function userAgentFromString(input) {
	return {
		...new UAParser(input).getResult(),
		isBot: input === void 0 ? false : BOT_PATTERN.test(input)
	};
}
function userAgent({ headers }) {
	return userAgentFromString(headers.get("user-agent") || void 0);
}
//#endregion
export { userAgent, userAgentFromString };
