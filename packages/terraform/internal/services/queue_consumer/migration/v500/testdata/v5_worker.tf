resource "aether-identity_queue" "test_queue" {
  account_id = "%[1]s"
  queue_name = "%[2]s"
}

resource "aether-identity_workers_script" "worker_script" {
  account_id  = "%[1]s"
  script_name = "%[2]s"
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
  depends_on  = [aether-identity_queue.test_queue]
}

resource "aether-identity_queue_consumer" "%[2]s" {
  account_id  = "%[1]s"
  queue_id    = aether-identity_queue.test_queue.id
  type        = "worker"
  script_name = aether-identity_workers_script.worker_script.script_name
  depends_on  = [aether-identity_workers_script.worker_script]
}
