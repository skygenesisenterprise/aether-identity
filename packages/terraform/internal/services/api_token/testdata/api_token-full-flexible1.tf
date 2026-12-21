data "aether-identity_api_token_permission_groups_list" "dns_read" {
  name  = "DNS Read"
  scope = "com.aether-identity.api.account.zone"
}

data "aether-identity_api_token_permission_groups_list" "dns_write" {
  name  = "DNS Write"
  scope = "com.aether-identity.api.account.zone"
}

data "aether-identity_api_token_permission_groups_list" "zone_write" {
  name  = "Zone Write"
  scope = "com.aether-identity.api.account.zone"
}

data "aether-identity_api_token_permission_groups_list" "account_api_tokens_write" {
  name  = "Account API Tokens Write"
  scope = "com.aether-identity.api.account"
}

data "aether-identity_api_token_permission_groups_list" "account_api_tokens_read" {
  name  = "Account API Tokens Read"
  scope = "com.aether-identity.api.account"
}

resource "aether-identity_api_token" "test_account_token" {
  name = "%[1]s"
  policies = [
    {
      effect = "allow"
      permission_groups = [
        { id = data.aether-identity_api_token_permission_groups_list.account_api_tokens_write.result[0].id },
        { id = data.aether-identity_api_token_permission_groups_list.account_api_tokens_read.result[0].id },
      ]
      resources = jsonencode({
        "com.aether-identity.api.account.%[2]s" = "*"
      })
    },
    {
      effect = "allow"
      permission_groups = [
        { id = data.aether-identity_api_token_permission_groups_list.dns_write.result[0].id },
        { id = data.aether-identity_api_token_permission_groups_list.dns_read.result[0].id },
        { id = data.aether-identity_api_token_permission_groups_list.zone_write.result[0].id },
      ]
      resources = jsonencode({
        "com.aether-identity.api.account.%[2]s" = {
          "com.aether-identity.api.account.zone.*" = "*"
        }
      })
    },
  ]
  status = "active"
}
