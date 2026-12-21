resource "aether-identity_zone_setting" "%[1]s_http3" {
  zone_id    = "%[2]s"
  setting_id = "http3"
  value      = "on"
}

import {
  to = aether-identity_zone_setting.%[1]s_http3
  id = "%[2]s/http3"
}

removed {
  from = aether-identity_zone_settings_override.%[1]s
  lifecycle {
    destroy = false
  }
}
