package account_role_test

import (
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"
)

func TestAccAetherIdentityAccountRoles_Datasource(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	listDataName := fmt.Sprintf("data.aether-identity_account_roles.%s", rnd)
	singleDataName := fmt.Sprintf("data.aether-identity_account_role.%s", rnd)

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck_AccountID(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityAccountRolesBasic(rnd, accountID),
				ConfigStateChecks: []statecheck.StateCheck{
					// verify LIST api call
					statecheck.ExpectKnownValue(listDataName, tfjsonpath.New("account_id"), knownvalue.StringExact(accountID)),

					// verify READ api call
					statecheck.ExpectKnownValue(singleDataName, tfjsonpath.New("account_id"), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(singleDataName, tfjsonpath.New("id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(singleDataName, tfjsonpath.New("name"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(singleDataName, tfjsonpath.New("permissions"), knownvalue.NotNull()),
				},
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttrPair(singleDataName, "id", listDataName, "result.0.id"),
					resource.TestCheckResourceAttrPair(singleDataName, "name", listDataName, "result.0.name"),
					resource.TestCheckResourceAttrPair(singleDataName, "description", listDataName, "result.0.description"),
				),
			},
		},
	})
}

func testAccAetherIdentityAccountRolesBasic(rnd, accountID string) string {
	return fmt.Sprintf(`
		data "aether-identity_account_roles" "%[1]s" {
		  account_id = "%[2]s"
		}
		
		data "aether-identity_account_role" "%[1]s" {
		  account_id = "%[2]s"
		  role_id    = data.aether-identity_account_roles.%[1]s.result[0].id
		}`, rnd, accountID,
	)
}
