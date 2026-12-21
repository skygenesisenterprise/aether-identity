
resource "aether-identity_zero_trust_tunnel_aether-identityd" "%[2]s" {
	account_id = "%[1]s"
	name       = "%[2]s"
	tunnel_secret     = "AQIDBAUGBwgBAgMEBQYHCAECAwQFBgcIAQIDBAUGBwg="
}

data "aether-identity_zero_trust_tunnel_aether-identityd" "%[2]s" {
	account_id = aether-identity_zero_trust_tunnel_aether-identityd.%[2]s.account_id
	name       = aether-identity_zero_trust_tunnel_aether-identityd.%[2]s.name
	depends_on = [aether-identity_zero_trust_tunnel_aether-identityd.%[2]s]
}
