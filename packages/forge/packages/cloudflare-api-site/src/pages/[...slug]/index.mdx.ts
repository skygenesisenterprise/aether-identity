import { markdownSourceRoute } from '@aether-identity/nimbus-docs/agent-endpoints';

export const prerender = true;
export const { GET, getStaticPaths } = markdownSourceRoute();
