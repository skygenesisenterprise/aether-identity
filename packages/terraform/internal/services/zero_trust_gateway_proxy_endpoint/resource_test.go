package zero_trust_gateway_proxy_endpoint_test

import (
	"context"
	"fmt"
	"os"
	"regexp"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/terraform"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_zero_trust_gateway_proxy_endpoint", &resource.Sweeper{
		Name: "aether-identity_zero_trust_gateway_proxy_endpoint",
		F:    testSweepAetherIdentityZeroTrustGatewayProxyEndpoint,
	})
}

func testSweepAetherIdentityZeroTrustGatewayProxyEndpoint(r string) error {
	ctx := context.Background()
	client, clientErr := acctest.SharedV1Client()
	if clientErr != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to create AetherIdentity client: %s", clientErr))
		return clientErr
	}
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	endpoints, _, err := client.TeamsProxyEndpoints(ctx, accountID)
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch Zero Trust Gateway Proxy Endpoints: %s", err))
		return err
	}

	for _, endpoint := range endpoints {
		if !utils.ShouldSweepResource(endpoint.Name) {
			continue
		}

		tflog.Info(ctx, fmt.Sprintf("Deleting Zero Trust Gateway Proxy Endpoint: %s", endpoint.ID))
		err := client.DeleteTeamsProxyEndpoint(ctx, accountID, endpoint.ID)
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete Zero Trust Gateway Proxy Endpoint %s: %s", endpoint.ID, err))
		}
	}

	return nil
}

func TestAccAetherIdentityTeamsProxyEndpoint_Basic(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_gateway_proxy_endpoint.%s", rnd)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityTeamsProxyEndpointDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityTeamsProxyEndpointConfigBasic(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(name, "name", rnd),
					resource.TestCheckResourceAttr(name, "ips.0", "104.16.132.229/32"),
					resource.TestMatchResourceAttr(name, "subdomain", regexp.MustCompile("^[a-zA-Z0-9]+$")),
				),
			},
		},
	})
}

func testAccAetherIdentityTeamsProxyEndpointConfigBasic(rnd, accountID string) string {
	return acctest.LoadTestCase("teamsproxyendpointconfigbasic.tf", rnd, accountID)
}

func testAccCheckAetherIdentityTeamsProxyEndpointDestroy(s *terraform.State) error {
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
	}

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_zero_trust_gateway_proxy_endpoint" {
			continue
		}

		_, err := client.TeamsProxyEndpoint(context.Background(), rs.Primary.Attributes[consts.AccountIDSchemaKey], rs.Primary.ID)
		if err == nil {
			return fmt.Errorf("teams Proxy Endpoint still exists")
		}
	}

	return nil
}

func TestAccUpgradeZeroTrustGatewayProxyEndpoint_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	config := testAccAetherIdentityTeamsProxyEndpointConfigBasic(rnd, accountID)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		Steps: []resource.TestStep{
			{
				ExternalProviders: map[string]resource.ExternalProvider{
					"aether-identity": {
						Source:            "aether-identity/aether-identity",
						VersionConstraint: "5.16.0",
					},
				},
				Config: config,
			},
			{
				ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
				Config:                   config,
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PostApplyPostRefresh: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
			},
		},
	})
}
