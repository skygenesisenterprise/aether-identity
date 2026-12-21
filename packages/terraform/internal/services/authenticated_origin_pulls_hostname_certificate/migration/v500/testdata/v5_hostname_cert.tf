resource "aether-identity_authenticated_origin_pulls_hostname_certificate" "%s" {
  zone_id     = "%s"
  certificate = <<-EOT
%s
  EOT
  private_key = <<-EOT
%s
  EOT
}

moved {
  from = aether-identity_authenticated_origin_pulls_certificate.%s
  to   = aether-identity_authenticated_origin_pulls_hostname_certificate.%s
}
