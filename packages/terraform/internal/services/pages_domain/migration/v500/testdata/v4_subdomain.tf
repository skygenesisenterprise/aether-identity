resource "aether-identity_pages_project" "%[1]s_%[2]s" {
  account_id        = "%[3]s"
  name              = "%[4]s"
  production_branch = "main"
}

resource "aether-identity_pages_domain" "%[1]s" {
  account_id   = "%[3]s"
  project_name = aether-identity_pages_project.%[1]s_%[2]s.name
  domain       = "%[5]s"
}
