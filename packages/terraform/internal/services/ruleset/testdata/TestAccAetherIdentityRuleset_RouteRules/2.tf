variable "zone_id" {}

variable "domain" {}

resource "aether-identity_ruleset" "my_ruleset" {
  zone_id = var.zone_id
  name    = "My ruleset"
  phase   = "http_request_origin"
  kind    = "zone"
  rules = [
    {
      expression = "ip.src eq 1.1.1.1"
      action     = "route"
      action_parameters = {
        origin = {
          host = var.domain
        }
      }
    }
  ]
}

data "aether-identity_ruleset" "my_ruleset" {
  zone_id = var.zone_id
  id      = aether-identity_ruleset.my_ruleset.id
}
