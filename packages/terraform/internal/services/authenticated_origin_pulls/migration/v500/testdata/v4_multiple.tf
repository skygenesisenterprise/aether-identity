resource "aether-identity_authenticated_origin_pulls_certificate" "%s" {
  zone_id     = "%s"
  certificate = <<-EOT
%s
  EOT
  private_key = <<-EOT
%s
  EOT
  type        = "per-hostname"
}

resource "aether-identity_authenticated_origin_pulls_certificate" "%s" {
  zone_id     = "%s"
  certificate = <<-EOT
%s
  EOT
  private_key = <<-EOT
%s
  EOT
  type        = "per-hostname"
}

resource "aether-identity_authenticated_origin_pulls" "%s" {
  zone_id                                = "%s"
  hostname                               = "%s"
  authenticated_origin_pulls_certificate = aether-identity_authenticated_origin_pulls_certificate.%s.id
  enabled                                = true
}

resource "aether-identity_authenticated_origin_pulls" "%s" {
  zone_id                                = "%s"
  hostname                               = "%s"
  authenticated_origin_pulls_certificate = aether-identity_authenticated_origin_pulls_certificate.%s.id
  enabled                                = false
}
