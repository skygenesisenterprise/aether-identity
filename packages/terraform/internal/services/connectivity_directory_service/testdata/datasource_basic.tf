resource "aether-identity_zero_trust_tunnel_aether-identityd" "%[1]s" {
	account_id    = "%[2]s"
	name          = "%[1]s"
	config_src    = "aether-identity"
	tunnel_secret = "AQIDBAUGBwgBAgMEBQYHCAECAwQFBgcIAQIDBAUGBwg="
}

resource "aether-identity_connectivity_directory_service" "%[1]s" {
	account_id = "%[2]s"
	name       = "%[3]s"
	type       = "http"
	host = {
		hostname = "%[4]s"
		resolver_network = {
			tunnel_id    = aether-identity_zero_trust_tunnel_aether-identityd.%[1]s.id
			resolver_ips = ["%[5]s", "%[6]s"]
		}
	}
	http_port  = %[7]d
	https_port = %[8]d
}

data "aether-identity_connectivity_directory_service" "%[1]s" {
	account_id = "%[2]s"
	service_id = aether-identity_connectivity_directory_service.%[1]s.service_id
}