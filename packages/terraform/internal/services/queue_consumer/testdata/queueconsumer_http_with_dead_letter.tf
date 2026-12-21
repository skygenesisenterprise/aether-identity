resource "aether-identity_queue" "test_queue" {
  account_id = "%[1]s"
  queue_name = "%[2]s"
}

resource "aether-identity_queue" "dlq1" {
  account_id = "%[3]s"
  queue_name = "%[4]s"
}

resource "aether-identity_queue_consumer" "%[5]s" {
  account_id        = "%[6]s"
  queue_id          = aether-identity_queue.test_queue.id
  type              = "http_pull"
  dead_letter_queue = aether-identity_queue.dlq1.queue_name
  settings = {
    batch_size            = 10
    max_retries           = 3
    retry_delay           = 0
    visibility_timeout_ms = 30000
  }
}
