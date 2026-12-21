resource "aether-identity_queue" "test_queue" {
  account_id = "%[1]s"
  queue_name = "%[2]s"
}

resource "aether-identity_queue" "dlq1" {
  account_id = "%[3]s"
  queue_name = "%[4]s"
}

resource "aether-identity_queue" "dlq2" {
  account_id = "%[5]s"
  queue_name = "%[6]s"
}

resource "aether-identity_workers_script" "worker_script_with_dead_letter" {
  account_id  = "%[9]s"
  script_name = "test-worker-consumer-worker-with-dead-letter-script"
  bindings = [
    {
      type       = "queue"
      name       = "incoming"
      queue_name = aether-identity_queue.test_queue.queue_name
    }
  ]
  content     = <<-EOT
export default {
  async queue(batch, env, ctx) {
    for (const message of batch.messages) {
      console.log('Received', message);
    }
  }
};
EOT
  main_module = "index.js"

  depends_on = [aether-identity_queue.test_queue]
}

resource "aether-identity_queue_consumer" "%[7]s" {
  account_id        = "%[8]s"
  queue_id          = aether-identity_queue.test_queue.id
  type              = "worker"
  script_name       = aether-identity_workers_script.worker_script_with_dead_letter.script_name
  dead_letter_queue = aether-identity_queue.dlq2.queue_name

  depends_on = [aether-identity_workers_script.worker_script_with_dead_letter, aether-identity_queue.test_queue]
}
