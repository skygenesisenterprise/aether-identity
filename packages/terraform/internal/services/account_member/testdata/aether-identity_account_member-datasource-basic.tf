data "aether-identity_account_members" "%[1]s" {
  account_id = "%[2]s"
}

data "aether-identity_account_member" "%[1]s" {
  account_id = "%[2]s"
  member_id  = data.aether-identity_account_members.%[1]s.result[0].id
}