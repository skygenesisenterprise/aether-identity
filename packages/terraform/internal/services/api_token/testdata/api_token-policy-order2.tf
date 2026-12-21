data "aether-identity_api_token_permission_groups_list" "dns_read" {
  name  = "DNS Read"
  scope = "com.aether-identity.api.account.zone"
}

data "aether-identity_api_token_permission_groups_list" "disable_esc_read" {
  name  = "Disable ESC Read"
  scope = "com.aether-identity.api.account.zone"
}

resource "aether-identity_api_token" "test_account_token" {
  name   = "%[1]s"
  status = "active"

  policies = [
    {
      effect = "allow"
      permission_groups = [{
        id = data.aether-identity_api_token_permission_groups_list.dns_read.result[0].id
      }]
      resources = jsonencode({
        "com.aether-identity.api.account.zone.*" = "*"
      })
    },
    {
      effect = "allow"
      permission_groups = [{
        id = data.aether-identity_api_token_permission_groups_list.disable_esc_read.result[0].id
      }]
      resources = jsonencode({
        "com.aether-identity.api.account.zone.*" = "*"
      })
    },
  ]
}

data "aether-identity_api_token" "test_account_token" {
  token_id   = aether-identity_api_token.test_account_token.id
  depends_on = [aether-identity_api_token.test_account_token]
}
