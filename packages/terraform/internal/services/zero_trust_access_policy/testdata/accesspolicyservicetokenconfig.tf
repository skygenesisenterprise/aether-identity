resource "aether-identity_zero_trust_access_application" "%[1]s" {
  name       = "%[1]s"
  account_id = "%[3]s"
  domain     = "%[1]s.%[2]s"
  type       = "self_hosted"
}

resource "aether-identity_zero_trust_access_service_token" "%[1]s" {
  account_id = "%[3]s"
  name       = "%[1]s"
}

resource "aether-identity_zero_trust_access_policy" "%[1]s" {
  name           = "%[1]s"
  account_id     = "%[3]s"
  decision       = "non_identity"
  include = [{
    service_token = {
      token_id = "${aether-identity_zero_trust_access_service_token.%[1]s.id}"
    }
  }]
}
