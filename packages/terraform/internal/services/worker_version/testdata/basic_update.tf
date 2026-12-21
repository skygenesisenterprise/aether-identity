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
  bindings = [
    {
      type = "plain_text"
      name = "NODE_ENV"
      text = "production"
    },
    {
      type = "version_metadata"
      name = "VERSION_METADATA"
    }
  ]
}