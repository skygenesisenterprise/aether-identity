package zero_trust_access_key_configuration_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_zero_trust_access_key_configuration", &resource.Sweeper{
		Name: "aether-identity_zero_trust_access_key_configuration",
		F:    testSweepAetherIdentityZeroTrustAccessKeyConfiguration,
	})
}

func testSweepAetherIdentityZeroTrustAccessKeyConfiguration(r string) error {
	ctx := context.Background()
	// Access Key Configuration is an account-level key rotation setting.
	// It's a singleton setting per account, not something that accumulates.
	// No sweeping required.
	tflog.Info(ctx, "Zero Trust Access Key Configuration doesn't require sweeping (account setting)")
	return nil
}

func TestAccAetherIdentityAccessKeysConfiguration_WithKeyRotationIntervalDaysSet(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_access_key_configuration.%s", rnd)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testAccessKeysConfigurationWithKeyRotationIntervalDays(rnd, accountID, 60),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, "key_rotation_interval_days", "60"),
				),
			},
		},
	})
}

func testAccessKeysConfigurationWithKeyRotationIntervalDays(rnd, accountID string, days int) string {
	return acctest.LoadTestCase("accesskeysconfigurationwithkeyrotationintervaldays.tf", rnd, accountID, days)
}

func TestAccUpgradeZeroTrustAccessKeyConfiguration_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	config := testAccessKeysConfigurationWithKeyRotationIntervalDays(rnd, accountID, 60)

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
