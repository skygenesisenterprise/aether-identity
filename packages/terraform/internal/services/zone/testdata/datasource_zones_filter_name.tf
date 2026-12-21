# Filter zones by name
data "aether-identity_zones" "%[1]s" {
  name = "%[2]s"
}