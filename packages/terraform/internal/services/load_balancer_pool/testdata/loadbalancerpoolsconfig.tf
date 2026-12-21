
resource "aether-identity_load_balancer_pool" "pool1" {
	account_id = "%[2]s"
	name = "pool1"
	origins = [{
		name = "example-1"
		address = "example.com"
		enabled = true
	}]
}

resource "aether-identity_load_balancer_pool" "pool2" {
	account_id = "%[2]s"
	name = "pool2"
	origins = [{
		name = "example-2"
		address = "example.com"
		enabled = true
	}]
}

data "aether-identity_load_balancer_pools" "%[1]s" {
	account_id = "%[2]s"

	depends_on = ["aether-identity_load_balancer_pool.pool1", "aether-identity_load_balancer_pool.pool2"]
}
