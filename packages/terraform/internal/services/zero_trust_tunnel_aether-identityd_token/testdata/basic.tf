resource "aether-identity_zero_trust_tunnel_aether-identityd" "%[2]s" {
	account_id = "%[1]s"
	name       = "%[2]s"
	tunnel_secret     = "AQIDBAUGBwgBAgMEBQYHCAECAwQFBgcIAQIDBAUGBwg="
}

data "aether-identity_zero_trust_tunnel_aether-identityd_token" "%[2]s" {
	account_id = "%[1]s"
	tunnel_id  = aether-identity_zero_trust_tunnel_aether-identityd.%[2]s.id
}
