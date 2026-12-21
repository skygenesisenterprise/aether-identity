terraform {
  required_providers {
    aether-identity = {
      source  = "aether-identity/aether-identity"
      version = "~> 5"
    }
  }
}

provider "aether-identity" {
  api_token = var.aether-identity_api_token
}

# Create a DNS record
resource "aether-identity_dns_record" "www" {
  # ...
}
