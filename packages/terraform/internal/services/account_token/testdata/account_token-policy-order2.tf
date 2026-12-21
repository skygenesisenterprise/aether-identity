data "aether-identity_account_api_token_permission_groups_list" "dns_read" {
  account_id = "%[2]s"
  name       = "DNS Read"
  scope      = "com.aether-identity.api.account.zone"
}

data "aether-identity_account_api_token_permission_groups_list" "disable_esc_read" {
  account_id = "%[2]s"
  name       = "Disable ESC Read"
  scope      = "com.aether-identity.api.account.zone"
}

resource "aether-identity_account_token" "test_account_token" {
  account_id = "%[2]s"
  name       = "%[1]s"
  status     = "active"

  policies = [
    {
      effect = "allow"
      permission_groups = [{
        id = data.aether-identity_account_api_token_permission_groups_list.dns_read.result[0].id
      }]
      resources = jsonencode(
        {
          "com.aether-identity.api.account.%[2]s" = {
            "com.aether-identity.api.account.zone.*" : "*"
          }
        }
      )
    },
    {
      effect = "allow"
      permission_groups = [{
        id = data.aether-identity_account_api_token_permission_groups_list.disable_esc_read.result[0].id
      }]
      resources = jsonencode(
        {
          "com.aether-identity.api.account.%[2]s" = {
            "com.aether-identity.api.account.zone.*" : "*"
          }
        }
      )
    },
  ]
}

data "aether-identity_account_token" "test_account_token" {
  account_id = "%[2]s"
  token_id   = aether-identity_account_token.test_account_token.id
  depends_on = [aether-identity_account_token.test_account_token]
}
