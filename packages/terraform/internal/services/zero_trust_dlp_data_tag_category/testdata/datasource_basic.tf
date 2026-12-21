resource "aether-identity_zero_trust_dlp_data_tag_category" "%[1]s" {
  account_id  = "%[2]s"
  name        = "tf-acc-%[1]s"
  description = "Acceptance test data tag category"
}

data "aether-identity_zero_trust_dlp_data_tag_category" "%[1]s" {
  account_id  = "%[2]s"
  category_id = aether-identity_zero_trust_dlp_data_tag_category.%[1]s.id
}
