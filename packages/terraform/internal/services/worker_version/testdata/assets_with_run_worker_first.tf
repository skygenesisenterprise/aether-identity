resource "aether-identity_worker" "%[1]s" {
  account_id = "%[2]s"
  name = "%[1]s"
}

resource "aether-identity_worker_version" "%[1]s" {
  account_id  = "%[2]s"
  worker_id   = aether-identity_worker.%[1]s.id
  main_module = "index.js"

  modules = [{
    name         = "index.js"
    content_file = "%[4]s"
    content_type = "application/javascript+module"
  }]

  assets = {
    directory = "%[3]s"
    config = {
      run_worker_first = %[5]s
    }
  }
}

