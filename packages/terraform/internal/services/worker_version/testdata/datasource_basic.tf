resource "aether-identity_worker" "%[1]s" {
  account_id = "%[2]s"
  name = "%[1]s"
}

resource "aether-identity_worker_version" "%[1]s" {
  account_id = "%[2]s"
  worker_id = aether-identity_worker.%[1]s.id
  modules = [
    {
      name         = "index.js"
      content_file = "%[3]s"
      content_type = "application/javascript+module"
    }
  ]
  main_module = "index.js"
}

data "aether-identity_worker_version" "%[1]s" {
  account_id = "%[2]s"
  worker_id = aether-identity_worker.%[1]s.id
  version_id = aether-identity_worker_version.%[1]s.id
  include = "modules"
}

