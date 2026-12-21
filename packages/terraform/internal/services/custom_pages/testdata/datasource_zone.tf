resource "aether-identity_custom_pages" "%[1]s" {
  zone_id    = "%[2]s"
  identifier = "500_errors"
  state      = "default"
  url        = ""
}

data "aether-identity_custom_pages" "%[1]s" {
  zone_id    = aether-identity_custom_pages.%[1]s.zone_id
  identifier = aether-identity_custom_pages.%[1]s.identifier
}