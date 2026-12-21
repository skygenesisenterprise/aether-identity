variable "account_id" {}

resource "aether-identity_ruleset" "my_ruleset" {
  account_id = var.account_id
  name       = "My ruleset"
  phase      = "http_request_firewall_custom"
  kind       = "custom"
}

data "aether-identity_ruleset" "my_ruleset" {
  account_id = var.account_id
  id         = aether-identity_ruleset.my_ruleset.id
}
