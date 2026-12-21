resource "aether-identity_load_balancer" "%[3]s" {
  zone_id = "%[1]s"
  name    = "tf-testacc-lb-custom-location-strategy-%[3]s.%[2]s"

  default_pools = ["${aether-identity_load_balancer_pool.%[3]s.id}"]
  fallback_pool = aether-identity_load_balancer_pool.%[3]s.id

  steering_policy = "off"
  proxied         = true

  location_strategy = {
    prefer_ecs = "always"
    mode       = "resolver_ip"
  }
}
