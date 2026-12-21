resource "aether-identity_r2_bucket" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s"
}

resource "aether-identity_r2_bucket_lifecycle" "%[1]s" {
  account_id  = "%[2]s"
  bucket_name = aether-identity_r2_bucket.%[1]s.name

  rules = [{
    id      = "datasource-test-rule"
    enabled = true
    conditions = {
      prefix = "test-data/"
    }
    delete_objects_transition = {
      condition = {
        type    = "Age"
        max_age = 604800 # 7 days
      }
    }
  }]
}

data "aether-identity_r2_bucket_lifecycle" "%[1]s" {
  account_id  = "%[2]s"
  bucket_name = aether-identity_r2_bucket_lifecycle.%[1]s.bucket_name
}