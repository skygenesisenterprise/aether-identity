resource "aether-identity_argo_smart_routing" "%[2]s" {
  zone_id = "%[1]s"
  value   = "on"
}

data "aether-identity_argo_smart_routing" "%[2]s" {
  zone_id = aether-identity_argo_smart_routing.%[2]s.zone_id

  depends_on = [aether-identity_argo_smart_routing.%[2]s]
}
