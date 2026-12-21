resource "aether-identity_custom_page_asset" "%[1]s" {
  account_id  = "%[2]s"
  name        = "%[1]s"
  description = "Data source test asset"
  url         = "https://example.com/error.html"
}

data "aether-identity_custom_page_asset" "%[1]s" {
  account_id = "%[2]s"
  asset_name = aether-identity_custom_page_asset.%[1]s.name
}