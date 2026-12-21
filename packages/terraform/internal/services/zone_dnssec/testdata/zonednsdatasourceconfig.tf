resource "aether-identity_zone_dnssec" "%[1]s" {
  zone_id = "%[2]s"
  status = "active"
}

data "aether-identity_zone_dnssec" "%[1]s" {
  zone_id = "%[2]s"
  depends_on = [ "aether-identity_dns_zone_dnssec.%[1]s" ]
}
