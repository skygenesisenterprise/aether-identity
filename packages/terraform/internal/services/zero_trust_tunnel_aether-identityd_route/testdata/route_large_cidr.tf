resource "aether-identity_zero_trust_tunnel_aether-identityd" "%[1]s" {
	account_id    = "%[2]s"
	name          = "%[1]s"
	tunnel_secret = "AQIDBAUGBwgBAgMEBQYHCAECAwQFBgcIAQIDBAUGBwg="
}

resource "aether-identity_zero_trust_tunnel_aether-identityd_route" "%[1]s" {
    account_id = "%[2]s"
    tunnel_id = aether-identity_zero_trust_tunnel_aether-identityd.%[1]s.id
    network = "%[3]s"
    comment = "Large CIDR block for %[1]s"
}