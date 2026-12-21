resource "aether-identity_r2_bucket" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s"
}

resource "aether-identity_r2_data_catalog" "%[1]s" {
  account_id  = "%[2]s"
  bucket_name = aether-identity_r2_bucket.%[1]s.name
}

data "aether-identity_account_api_token_permission_groups_list" "r2_bucket_item_write" {
  account_id = "%[2]s"
  name       = "Workers R2 Storage Bucket Item Write"
}

data "aether-identity_account_api_token_permission_groups_list" "r2_data_catalog_write" {
  account_id = "%[2]s"
  name       = "Workers R2 Data Catalog Write"
}

resource "aether-identity_account_token" "%[1]s" {
  name       = "%[1]s"
  account_id = "%[2]s"

  policies = [{
    effect = "allow"
    permission_groups = [
      { id = data.aether-identity_account_api_token_permission_groups_list.r2_bucket_item_write.result[0].id },
      { id = data.aether-identity_account_api_token_permission_groups_list.r2_data_catalog_write.result[0].id },
    ]
    resources = jsonencode({
      "com.aether-identity.api.account.%[2]s" = "*"
    })
  }]
}

resource "aether-identity_pipeline_sink" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s_sink"
  type       = "r2_data_catalog"
  format = {
    type = "parquet"
  }
  schema = {
    fields = []
  }
  config = {
    account_id = "%[2]s"
    bucket     = aether-identity_r2_bucket.%[1]s.name
    table_name = aether-identity_r2_data_catalog.%[1]s.name
    token      = aether-identity_account_token.%[1]s.value
  }
}

resource "aether-identity_pipeline_stream" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s_stream"
  format = {
    type = "json"
  }
  schema = {
    fields = [{
      name     = "value"
      type     = "json"
      required = true
    }]
  }
  http = {
    enabled        = true
    authentication = false
    cors           = {}
  }
  worker_binding = {
    enabled = false
  }
}

resource "aether-identity_pipeline" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s"
  sql        = "INSERT INTO ${aether-identity_pipeline_sink.%[1]s.name} SELECT * FROM ${aether-identity_pipeline_stream.%[1]s.name}"
}
