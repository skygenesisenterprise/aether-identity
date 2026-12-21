resource "aether-identity_queue" "test_queue" {
  account_id = "%[1]s"
  queue_name = "%[2]s"
}

resource "aether-identity_workers_script" "worker_script_updated" {
  account_id  = "%[5]s"
  script_name = "test-worker-consumer-worker-update-script"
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
      console.log('Updated, received', message);
    }
  }
};
EOT
  main_module = "index.js"

  depends_on = [aether-identity_queue.test_queue]
}

resource "aether-identity_queue_consumer" "%[3]s" {
  account_id  = "%[4]s"
  queue_id    = aether-identity_queue.test_queue.id
  type        = "worker"
  script_name = aether-identity_workers_script.worker_script_updated.script_name

  depends_on = [aether-identity_workers_script.worker_script_updated, aether-identity_queue.test_queue]
}
