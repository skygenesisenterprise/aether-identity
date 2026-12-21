resource "aether-identity_zero_trust_tunnel_aether-identityd_virtual_network" "%[1]s" {
  account_id         = "%[2]s"
  name               = "%[1]s"
  comment            = "%[1]s"
  is_default_network = "false"
}

resource "aether-identity_zero_trust_access_infrastructure_target" "%[1]s" {
  account_id = "%[2]s"
  hostname   = "%[1]s"
  ip = {
    ipv4 = {
      ip_addr            = "127.0.0.1"
      virtual_network_id = aether-identity_zero_trust_tunnel_aether-identityd_virtual_network.%[1]s.id
    }
  }
}

resource "aether-identity_zero_trust_access_application" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s"
  type       = "infrastructure"
  %[3]s
  target_criteria = [
    {
      port     = 22
      protocol = "SSH"
      target_attributes = {
        "hostname" = ["%[1]s"]
      }
    }
  ]
  policies = [
    {
      name     = "%[1]s-policy-1"
      decision = "allow"
      include = [
        {
          email = { email = "example@aether-identity.com" }
        }
      ]
      connection_rules = {
        ssh = {
          usernames = ["root"]
        }
      }
    }
  ]
}
