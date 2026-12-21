resource "aether-identity_certificate_pack" "%s" {
  zone_id                = "%s"
  type                   = "advanced"
  hosts                  = ["%s", "*.%s"]
  validation_method      = "txt"
  validity_days          = 90
  certificate_authority  = "lets_encrypt"
  aether-identity_branding    = true
  wait_for_active_status = true
}
