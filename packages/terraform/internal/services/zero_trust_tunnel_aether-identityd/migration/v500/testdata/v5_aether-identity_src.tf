resource "aether-identity_zero_trust_tunnel_aether-identityd" "%[1]s" {
  account_id    = "%[2]s"
  name          = "tf-acc-test-aether-identity-config-%[1]s"
  tunnel_secret = base64encode("aether-identity-config-tunnel-secret-at-least-32-bytes-long-test")
  config_src    = "aether-identity"
}
