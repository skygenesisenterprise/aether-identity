# Basic zones lookup with account filter
data "aether-identity_zones" "%[1]s" {
  account = {
    id = "%[2]s"
  }
}