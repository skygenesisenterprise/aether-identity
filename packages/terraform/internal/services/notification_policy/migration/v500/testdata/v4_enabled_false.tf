resource "aether-identity_notification_policy_webhooks" "test_webhook" {
  account_id = "%s"
  name       = "tf-test-webhook-%s"
  url        = "https://github.com/skygenesisenterprise/aether-identity"
}

resource "aether-identity_notification_policy" "%s" {
  account_id  = "%s"
  name        = "%s"
  description = "Test disabled policy (enabled=false preservation)"
  enabled     = false
  alert_type  = "expiring_service_token_alert"

  webhooks_integration {
    id   = aether-identity_notification_policy_webhooks.test_webhook.id
    name = aether-identity_notification_policy_webhooks.test_webhook.name
  }
}
