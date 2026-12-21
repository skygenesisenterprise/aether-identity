moved {
  from = aether-identity_access_policy.%[1]s
  to   = aether-identity_zero_trust_access_policy.%[1]s
}

moved {
  from = aether-identity_access_application.%[1]s
  to   = aether-identity_zero_trust_access_application.%[1]s
}

resource "aether-identity_zero_trust_access_policy" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s-policy"
  decision   = "allow"
  include = [{
    everyone = true
  }]
}

resource "aether-identity_zero_trust_access_application" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s"
  domain     = "%[1]s.%[3]s"
  type       = "self_hosted"
  session_duration = "24h"

  policies = [{
    id = aether-identity_zero_trust_access_policy.%[1]s.id
  }]
}
