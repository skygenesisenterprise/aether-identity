
data "aether-identity_zones" "%[2]s" {
  filter {
    name = "foo-net"
    lookup_type = "contains"
    // This is an ordering fix to ensure that the test suite doesn't assert
    // state before all the resources are available.
    paused = "${aether-identity_zone.foo_net.paused}"
  }
}

%[1]s
