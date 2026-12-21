resource "aether-identity_r2_bucket" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s"
}

resource "aether-identity_api_token" "%[1]s" {
  name   = "%[1]s-service-token"
  status = "active"
  policies = [{
    effect = "allow"
    permission_groups = [
      { id = "9e9b428a0bcd46fd80e580b46a69963c" },
      { id = "bf7481a1826f439697cb59a20b22293e" }
    ]
    resources = jsonencode({
      "com.aether-identity.api.account.%[2]s" = "*"
    })
  }]
}

resource "aether-identity_ai_search_token" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s-token"
  cf_api_id  = aether-identity_api_token.%[1]s.id
  cf_api_key = aether-identity_api_token.%[1]s.value
}

resource "aether-identity_ai_search_instance" "%[1]s" {
  account_id = "%[2]s"
  id         = "%[1]s"
  source     = aether-identity_r2_bucket.%[1]s.name
  type       = "r2"
  token_id   = aether-identity_ai_search_token.%[1]s.id
}
