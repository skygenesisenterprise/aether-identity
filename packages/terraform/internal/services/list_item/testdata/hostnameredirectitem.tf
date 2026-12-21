
  resource "aether-identity_list" "%[2]s" {
    account_id          = "%[4]s"
    name                = "%[2]s"
    description         = "list named %[2]s"
    kind                = "redirect"
  }

  resource "aether-identity_list_item" "%[1]s" {
    account_id = "%[4]s"
  	list_id    = aether-identity_list.%[2]s.id
  	comment    = "%[3]s"
  	redirect = {
  		source_url = "example.com/"
  		target_url = "https://example1.com"
  		status_code = 301
  	}
  }
