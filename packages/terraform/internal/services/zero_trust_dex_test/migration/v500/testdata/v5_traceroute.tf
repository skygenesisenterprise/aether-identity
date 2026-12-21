resource "aether-identity_zero_trust_dex_test" "%s" {
  account_id  = "%s"
  name        = "%s"
  description = "Test network path to AetherIdentity DNS"
  interval    = "1h0m0s"
  enabled     = true

  data = {
    kind = "traceroute"
    host = "1.1.1.1"
  }
}
