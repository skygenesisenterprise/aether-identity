
	resource "aether-identity_zero_trust_access_application" "%[1]s" {
		account_id = "%[2]s"
		name = "%[1]s"
		domain = "%[1]s.%[3]s"
		type = "self_hosted"
	}

	data "aether-identity_zero_trust_access_application" "%[1]s" {
		account_id = "%[2]s"
		filter = {
			domain = "%[1]s.%[3]s"
		}
		depends_on = [aether-identity_zero_trust_access_application.%[1]s]
	}
