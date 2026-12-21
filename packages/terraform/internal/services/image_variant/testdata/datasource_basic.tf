resource "aether-identity_image_variant" "%[1]s" {
  account_id = "%[2]s"
  id         = "%[1]s"

  options = {
    fit      = "scale-down"
    height   = 480
    width    = 640
    metadata = "keep"
  }
}

data "aether-identity_image_variant" "%[1]s" {
  account_id = "%[2]s"
  variant_id = aether-identity_image_variant.%[1]s.id
}
