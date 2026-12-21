# Look up zone by name only
data "aether-identity_zone" "%[1]s" {
  filter = {
    name = "%[2]s"
  }
}