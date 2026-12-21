resource "aether-identity_zero_trust_dlp_sensitivity_group" "%[1]s" {
  account_id  = "%[2]s"
  name        = "tf-acc-%[1]s"
  description = "Acceptance test sensitivity group"
}

data "aether-identity_zero_trust_dlp_sensitivity_group" "%[1]s" {
  account_id           = "%[2]s"
  sensitivity_group_id = aether-identity_zero_trust_dlp_sensitivity_group.%[1]s.id
}
