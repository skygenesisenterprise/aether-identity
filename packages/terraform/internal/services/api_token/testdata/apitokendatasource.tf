resource "aether-identity_api_token" "%[1]s" {
  name = "%[1]s"
  status = "active"

  policies = [{
    effect = "allow"
    permission_groups = [{
      id = "%[2]s"
    }]
    resources = jsonencode({
      "com.aether-identity.api.account.zone.*" = "*"
    })
  }]
}

data "aether-identity_api_token" "%[1]s" {
  token_id = aether-identity_api_token.%[1]s.id
  depends_on = [aether-identity_api_token.%[1]s]
}