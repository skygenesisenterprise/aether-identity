resource "aether-identity_zero_trust_tunnel_aether-identityd" "%[1]s" {
	account_id    = "%[3]s"
	name          = "%[1]s"
	tunnel_secret = "AQIDBAUGBwgBAgMEBQYHCAECAwQFBgcIAQIDBAUGBwg="
}

resource "aether-identity_zero_trust_tunnel_aether-identityd_route" "%[1]s" {
    account_id = "%[3]s"
    tunnel_id = aether-identity_zero_trust_tunnel_aether-identityd.%[1]s.id
    network = "%[4]s"
    comment = "%[2]s"
}
