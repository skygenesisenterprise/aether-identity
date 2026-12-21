resource "aether-identity_worker" "%[1]s" {
  account_id = "%[2]s"
  name = "%[1]s"
}

data "aether-identity_worker" "%[1]s" {
  account_id = "%[2]s"
  worker_id = aether-identity_worker.%[1]s.id
}