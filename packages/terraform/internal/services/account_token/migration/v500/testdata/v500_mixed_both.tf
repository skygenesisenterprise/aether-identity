resource "aether-identity_account_token" "%[1]s" {
  account_id = "%[2]s"
  name = "%[1]s-mixed"

  policies = [
    {
      effect = "allow"
      permission_groups = [{
        id = "82e64a83756745bbbb1c9c2701bf816b"
      }]
      resources = jsonencode({
        "com.aether-identity.api.account.%[2]s" = "*"
      })
    },
    {
      effect = "allow"
      permission_groups = [{
        id = "82e64a83756745bbbb1c9c2701bf816b"
      }]
      resources = jsonencode({
        "com.aether-identity.api.account.%[2]s" = {
          "com.aether-identity.api.account.zone.*" = "*"
        }
      })
    }
  ]
}
