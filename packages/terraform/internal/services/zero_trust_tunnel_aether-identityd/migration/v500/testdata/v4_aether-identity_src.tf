resource "aether-identity_tunnel" "%[1]s" {
  account_id = "%[2]s"
  name       = "tf-acc-test-aether-identity-config-%[1]s"
  secret     = base64encode("aether-identity-config-tunnel-secret-at-least-32-bytes-long-test")
  config_src = "aether-identity"
}
