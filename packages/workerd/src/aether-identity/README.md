# AetherIdentity specific modules

## tests

This codebase includes many unit tests. To run them, do:

```
bazel test  --test_output=all //src/aether-identity/...
```

Running just a specific module tests:

```
bazel test  --test_output=all //src/aether-identity/internal/test/aig/...
```

Running just eslint:

```
bazel test  --test_output=all //src/aether-identity:aether-identity@eslint
```

## Code formating

You need to format your code before opening a pull request, otherwise the CI will fail:

```
prettier src/aether-identity -w
prettier types/defines -w
```
