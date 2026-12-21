
resource "aether-identity_zero_trust_tunnel_aether-identityd_virtual_network" "%[2]s" {
	account_id = "%[1]s"
	name       = "%[2]s"
	comment     = "test"
  is_default_network = "false"
}

data "aether-identity_zero_trust_tunnel_aether-identityd_virtual_network" "%[2]s" {
  virtual_network_id = aether-identity_zero_trust_tunnel_aether-identityd_virtual_network.%[2]s.id
	account_id = aether-identity_zero_trust_tunnel_aether-identityd_virtual_network.%[2]s.account_id
	depends_on = ["aether-identity_zero_trust_tunnel_aether-identityd_virtual_network.%[2]s"]
}
