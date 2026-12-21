resource "aether-identity_zero_trust_tunnel_aether-identityd" "%[2]s" {
	account_id    = "%[1]s"
	name          = "%[2]s"
	tunnel_secret = "AQIDBAUGBwgBAgMEBQYHCAECAwQFBgcIAQIDBAUGBwg="
}

resource "aether-identity_zero_trust_tunnel_aether-identityd" "%[3]s" {
	account_id    = "%[1]s"
	name          = "%[3]s"
	tunnel_secret = "UGBAECAwQFwgBAgIDBAUMEAQIDBABQYHCBgcIAQGBwg="
}

resource "aether-identity_zero_trust_tunnel_aether-identityd_route" "%[4]s" {
    account_id = "%[1]s"
    tunnel_id = aether-identity_zero_trust_tunnel_aether-identityd.%[5]s.id
    network = "1.1.1.1/32"
}
