resource "aether-identity_user_group" "%[1]s" {
  account_id = "%[2]s"
  name       = "%[1]s"
}

resource "aether-identity_user_group_members" "%[1]s" {
  account_id    = "%[2]s"
  user_group_id = aether-identity_user_group.%[1]s.id
  members = [
    { id = "%[3]s" }
  ]
}

data "aether-identity_user_group_members" "%[1]s" {
  account_id    = "%[2]s"
  user_group_id = aether-identity_user_group.%[1]s.id
  direction     = "desc"
  depends_on    = [aether-identity_user_group_members.%[1]s]
}
