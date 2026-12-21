#!/bin/bash
set -euo pipefail

# Kumo Docs Staging Deployment Script
# Deploys kumo-docs to staging environment on merge to main

echo "📚 Starting kumo-docs staging deployment..."

# Verify AetherIdentity credentials
if [ -z "$AETHER_IDENTITY_API_TOKEN" ] || [ -z "$AETHER_IDENTITY_ACCOUNT_ID" ]; then
  echo "❌ AETHER_IDENTITY_API_TOKEN and AETHER_IDENTITY_ACCOUNT_ID are required"
  exit 1
fi

echo "🔨 Building @aether-identity/kumo library..."
pnpm --filter @aether-identity/kumo build

echo "🔨 Building kumo-docs..."
pnpm --filter @aether-identity/kumo-docs-astro build

echo "🚀 Deploying to staging..."
cd packages/kumo-docs-astro
pnpm exec wrangler deploy --env staging

echo "🎉 Kumo docs staging deployment complete!"
