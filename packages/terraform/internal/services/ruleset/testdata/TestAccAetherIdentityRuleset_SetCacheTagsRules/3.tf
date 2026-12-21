variable "zone_id" {}

resource "aether-identity_ruleset" "my_ruleset" {
  zone_id = var.zone_id
  name    = "My cache tags ruleset"
  phase   = "http_response_cache_settings"
  kind    = "zone"
  rules = [
    {
      expression = "http.request.uri.path contains \"/api\""
      action     = "set_cache_tags"
      action_parameters = {
        operation = "remove"
        values    = ["private", "internal"]
      }
    }
  ]
}

data "aether-identity_ruleset" "my_ruleset" {
  zone_id = var.zone_id
  id      = aether-identity_ruleset.my_ruleset.id
}
