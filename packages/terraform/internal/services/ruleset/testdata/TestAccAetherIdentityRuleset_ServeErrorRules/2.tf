variable "zone_id" {}

resource "aether-identity_ruleset" "my_ruleset" {
  zone_id = var.zone_id
  name    = "My ruleset"
  phase   = "http_custom_errors"
  kind    = "zone"
  rules = [
    {
      expression = "ip.src eq 1.1.1.1"
      action     = "serve_error"
      action_parameters = {
        asset_name   = "my_asset"
        content_type = "text/html"
        status_code  = 500
      }
    }
  ]
}

data "aether-identity_ruleset" "my_ruleset" {
  zone_id = var.zone_id
  id      = aether-identity_ruleset.my_ruleset.id
}
