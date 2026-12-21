resource "aether-identity_zero_trust_tunnel_aether-identityd" "%[1]s" {
		  account_id = "%[2]s"
		  name       = "%[1]s"
		  tunnel_secret     = "%[3]s"
		}

resource "aether-identity_zero_trust_tunnel_aether-identityd_config" "%[1]s" {
  account_id = "%[2]s"
  tunnel_id  = aether-identity_zero_trust_tunnel_aether-identityd.%[1]s.id

  config = {
    origin_request = {
      no_tls_verify = true
    }
    ingress = [{
      hostname = "foo"
      service  = "https://10.0.0.1:8006"
    },
    {
      service = "http_status:501"
    }]
  }
}
