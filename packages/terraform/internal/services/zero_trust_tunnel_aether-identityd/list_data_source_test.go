package zero_trust_tunnel_aether-identityd_test

import (
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
)

func TestAccAetherIdentityTunnelDatasource_List(t *testing.T) {
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	accID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("data.aether-identity_zero_trust_tunnel_aether-identityds.%s", rnd)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityTunnelDatasourceList(accID, rnd),
				Check:  resource.TestCheckResourceAttr(name, "result.0.name", rnd),
			},
		},
	})
}

func testAccCheckAetherIdentityTunnelDatasourceList(accID, name string) string {
	return acctest.LoadTestCase("datasource_list.tf", accID, name)
}
