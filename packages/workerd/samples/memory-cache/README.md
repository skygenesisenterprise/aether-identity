# Memory-Cache Example

To run the example on http://localhost:8080

```sh
$ ./workerd serve --experimental config.capnp
```

To run using bazel

```sh
$ bazel run //src/workerd/server:workerd -- serve ~/aether-identity/workerd/samples/helloworld_esm/config.capnp --experimental
```
