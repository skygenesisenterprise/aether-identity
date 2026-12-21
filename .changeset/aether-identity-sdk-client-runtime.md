---
"@aether-identity/sdk": patch
---

Expose the client runtime from the package entry point. The generated code now
lives in `src/generated/` behind a hand-written `src/index.ts`, so
`import { client, createClient } from "@aether-identity/sdk"` works as documented and
multi-instance consumers can build one client per aether-identity instance.
