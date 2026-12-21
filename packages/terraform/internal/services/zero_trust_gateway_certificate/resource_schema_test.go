// File generated from our OpenAPI spec by Stainless. See CONTRIBUTING.md for details.

package zero_trust_gateway_certificate_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	cfv7 "github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/zero_trust"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/terraform"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/services/zero_trust_gateway_certificate"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/test_helpers"
)

func TestZeroTrustGatewayCertificateModelSchemaParity(t *testing.T) {
	t.Parallel()
	model := (*zero_trust_gateway_certificate.ZeroTrustGatewayCertificateModel)(nil)
	schema := zero_trust_gateway_certificate.ResourceSchema(context.TODO())
	errs := test_helpers.ValidateResourceModelSchemaIntegrity(model, schema)
	errs.Report(t)
}

func testAccAetherIdentityTeamsGatewayCert(rnd, accountID string) string {
	return acctest.LoadTestCase("teamscertificateconfigbasic.tf", rnd, accountID)
}

func testAccAetherIdentityTeamsGatewayCertActivate(rnd, accountID string) string {
	return acctest.LoadTestCase("teamscertificateconfigbasic-activate.tf", rnd, accountID)
}

func testAccAetherIdentityTeamsGatewayCertDeactivate(rnd, accountID string) string {
	return acctest.LoadTestCase("teamscertificateconfigbasic-deactivate.tf", rnd, accountID)
}

func testAccCheckAetherIdentityTeamsGatewayCertDestroy(s *terraform.State) error {
	client := acctest.SharedClient()

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_zero_trust_gateway_certificate" {
			continue
		}

		accountId := rs.Primary.Attributes[consts.AccountIDSchemaKey]
		_, err := client.ZeroTrust.Gateway.Certificates.Get(context.Background(), rs.Primary.ID, zero_trust.GatewayCertificateGetParams{
			AccountID: cfv7.F(accountId),
		})
		if err == nil {
			return fmt.Errorf("Teams cert still exists")
		}
	}

	return nil
}

func TestAccAetherIdentityTeamsCertificateLifeCycle(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	resourceName := fmt.Sprintf("aether-identity_zero_trust_gateway_certificate.%s", rnd)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityTeamsGatewayCertDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityTeamsGatewayCert(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(resourceName, "issuer_org", "AetherIdentity, Inc."),
					resource.TestCheckResourceAttr(resourceName, "in_use", "false"),
					resource.TestCheckNoResourceAttr(resourceName, "activate"),
				),
			},
			{
				Config: testAccAetherIdentityTeamsGatewayCertActivate(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(resourceName, "issuer_org", "AetherIdentity, Inc."),
					resource.TestCheckResourceAttr(resourceName, "in_use", "false"),
					resource.TestCheckResourceAttr(resourceName, "activate", "true"),
				),
			},
			{
				Config: testAccAetherIdentityTeamsGatewayCertDeactivate(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(resourceName, "issuer_org", "AetherIdentity, Inc."),
					resource.TestCheckResourceAttr(resourceName, "in_use", "false"),
					resource.TestCheckResourceAttr(resourceName, "activate", "false"),
				),
			},
		},
	})
}

func TestAccAetherIdentityTeamsCertificate_CreateWithActivate(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := fmt.Sprintf("aether-identity_zero_trust_gateway_certificate.%s", rnd)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityTeamsGatewayCertDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityTeamsGatewayCertActivate(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(resourceName, "issuer_org", "AetherIdentity, Inc."),
					resource.TestCheckResourceAttr(resourceName, "in_use", "false"),
					resource.TestCheckResourceAttr(resourceName, "activate", "true"),
				),
			},
			{
				Config: testAccAetherIdentityTeamsGatewayCertDeactivate(rnd, accountID),
			},
		},
	})
}

func TestAccAetherIdentityTeamsCertificate_CreateWithDeactivate(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := fmt.Sprintf("aether-identity_zero_trust_gateway_certificate.%s", rnd)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityTeamsGatewayCertDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityTeamsGatewayCertDeactivate(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(resourceName, "issuer_org", "AetherIdentity, Inc."),
					resource.TestCheckResourceAttr(resourceName, "in_use", "false"),
					resource.TestCheckResourceAttr(resourceName, "activate", "false"),
				),
			},
		},
	})
}
