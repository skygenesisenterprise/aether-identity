# Look up zone by zone ID
data "aether-identity_zone" "%[1]s" {
  zone_id = "%[2]s"
}