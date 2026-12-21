resource "aether-identity_zone" "%[3]s" {
  account = {
    id = "%[4]s"
  }
  name = "%[5]s"
  type = "full"
}

resource "aether-identity_zone_subscription" "%[1]s" {
  zone_id = aether-identity_zone.%[3]s.id

  rate_plan = {
    id = "%[2]s"
  }
}