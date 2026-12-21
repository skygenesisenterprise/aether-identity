---
"@aether-identity/server": minor
"@aether-identity/app": minor
---

Add Aether Identity generated hostnames: applications deployed on managed Cloud
receive a stable `<application>.aether-identity.app` URL. Allocation is atomic (unique
hostname index with collision suffixes), survives redeployments, is routed
through the existing Traefik file provider and provisioned over HTTPS. The
central `*.aether-identity.app` wildcard is bootstrapped through the AetherIdentity API with
a scoped token, and released hostnames are kept as tombstones so a name can
never be reused by another tenant.
