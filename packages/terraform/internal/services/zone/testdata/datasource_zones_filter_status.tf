# Filter zones by account and status
data "aether-identity_zones" "%[1]s" {
  account = {
    id = "%[2]s"
  }
  status = "%[3]s"
}