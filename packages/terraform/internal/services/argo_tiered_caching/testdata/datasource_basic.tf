resource "aether-identity_argo_tiered_caching" "%[2]s" {
	zone_id = "%[1]s"
	value   = "on"
}

data "aether-identity_argo_tiered_caching" "%[2]s" {
	zone_id = aether-identity_argo_tiered_caching.%[2]s.zone_id
	
	depends_on = [aether-identity_argo_tiered_caching.%[2]s]
}