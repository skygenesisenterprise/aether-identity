resource "aether-identity_custom_pages" "%[1]s" {
  account_id = "%[2]s"
  identifier = "basic_challenge"
  state      = "default"
  url        = ""
}

data "aether-identity_custom_pages" "%[1]s" {
  account_id = aether-identity_custom_pages.%[1]s.account_id
  identifier = aether-identity_custom_pages.%[1]s.identifier
}
