variable "account_id" {}

variable "zone_id" {}

resource "aether-identity_ruleset" "my_first_ruleset" {
  account_id = var.account_id
  name       = "My first ruleset"
  phase      = "http_request_firewall_custom"
  kind       = "root"
}

resource "aether-identity_ruleset" "my_second_ruleset" {
  account_id = var.account_id
  name       = "My second ruleset"
  phase      = "http_request_firewall_managed"
  kind       = "root"
}

data "aether-identity_rulesets" "my_zone_rulesets" {
  zone_id = var.zone_id
  depends_on = [
    aether-identity_ruleset.my_third_ruleset,
    aether-identity_ruleset.my_fourth_ruleset
  ]
}

resource "aether-identity_ruleset" "my_third_ruleset" {
  zone_id = var.zone_id
  name    = "My third ruleset"
  phase   = "http_request_firewall_custom"
  kind    = "zone"
}

resource "aether-identity_ruleset" "my_fourth_ruleset" {
  zone_id = var.zone_id
  name    = "My fourth ruleset"
  phase   = "http_request_firewall_managed"
  kind    = "zone"
}

data "aether-identity_rulesets" "my_account_rulesets" {
  account_id = var.account_id
  depends_on = [
    aether-identity_ruleset.my_first_ruleset,
    aether-identity_ruleset.my_second_ruleset
  ]
}
