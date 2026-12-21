resource "aether-identity_user_group" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s"
}

data "aether-identity_user_groups" "%[1]s" {
  account_id = "%[2]s"
  depends_on = [aether-identity_user_group.%[1]s]
}

data "aether-identity_user_group" "%[1]s" {
  account_id    = "%[2]s"
  user_group_id = aether-identity_user_group.%[1]s.id
}
