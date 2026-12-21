# Aether Identity

An open-source, self-hosted enterprise identity and access management platform providing OAuth 2.0, OpenID Connect (OIDC), multi-factor authentication, and secure account management for applications and services.

Aether Identity is developed and maintained by **Sky Genesis Enterprise**.

## Repository

- **Product:** Aether Identity
- **Organization:** Sky Genesis Enterprise
- **Source:** https://github.com/skygenesisenterprise/aether-identity
- **License:** Apache-2.0 (see [LICENSE](./LICENSE) and [NOTICE.md](./NOTICE.md))

## Self-hosted deployment

The repository ships a canonical Docker Compose topology and a single product image. Copy the environment template, fill in the required secrets, then start the stack:

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD, REDIS_PASSWORD and BETTER_AUTH_SECRET in .env
docker compose up --build -d
```

The dashboard is published on `AETHER_IDENTITY_PORT` (default `3000`) and the API on `AETHER_IDENTITY_API_PORT` (default `4000`). See [the installation guide](./docs/content/docs/core/manual-installation.mdx) and [the documentation](./docs/content/docs/index.mdx) for configuration, providers, backups and upgrades.

## Development

```bash
pnpm dev                 # dashboard development server
pnpm server:dev          # API development server
pnpm build               # build all workspace packages
pnpm lint                # lint workspace packages
```

Workspace packages use the `@aether-identity` scope. The main applications live in `apps/`, the API and shared services in `packages/server`, the CLI in `packages/cli` and the MCP tooling in `packages/mcp`.

## Attribution

Aether Identity is a derivative work based in part on upstream open-source projects. All required copyright and license notices are preserved in [NOTICE.md](./NOTICE.md). Third-party vendored packages under `packages/` retain their upstream names, licenses and import paths.

SPDX-License-Identifier: Apache-2.0
