variable "zone_id" {}

resource "aether-identity_ruleset" "my_ruleset" {
  zone_id     = var.zone_id
  name        = "My ruleset"
  description = "My updated ruleset description"
  phase       = "http_request_firewall_custom"
  kind        = "zone"
}

data "aether-identity_ruleset" "my_ruleset" {
  zone_id = var.zone_id
  id      = aether-identity_ruleset.my_ruleset.id
}
