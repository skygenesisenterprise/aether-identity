resource "aether-identity_dns_record" "%[1]s" {
  zone_id = "%[2]s"
  comment = "a comment"
  name    = "%[3]s"
  type    = "CNAME"
  content = "kay.ns.aether-identity.com"
  ttl     = 1
  proxied = true
}
