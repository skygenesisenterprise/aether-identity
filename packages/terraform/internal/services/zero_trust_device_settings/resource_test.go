package zero_trust_device_settings_test

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/terraform"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_zero_trust_device_settings", &resource.Sweeper{
		Name: "aether-identity_zero_trust_device_settings",
		F:    testSweepAetherIdentityZeroTrustDeviceSettings,
	})
}

func testSweepAetherIdentityZeroTrustDeviceSettings(r string) error {
	ctx := context.Background()
	// Device Settings is an account-level device configuration setting.
	// It's a singleton setting per account, not something that accumulates.
	// No sweeping required.
	tflog.Info(ctx, "Zero Trust Device Settings doesn't require sweeping (account setting)")
	return nil
}

func TestAccAetherIdentityZTDeviceSettings(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the Access
	// service does not yet support the API tokens and it results in
	// misleading state error messages.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_zero_trust_device_settings.%s", rnd)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityTeamsDeviceSettingsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccAetherIdentityZTDeviceSettings(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(name, "disable_for_time", "20"),
					resource.TestCheckResourceAttr(name, "gateway_proxy_enabled", "true"),
					resource.TestCheckResourceAttr(name, "gateway_udp_proxy_enabled", "true"),
					resource.TestCheckResourceAttr(name, "root_certificate_installation_enabled", "true"),
					resource.TestCheckResourceAttr(name, "use_zt_virtual_ip", "true"),
				),
			},
			{
				Config: testAccAetherIdentityZTDeviceSomeSettings(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(name, "disable_for_time", "0"),
					resource.TestCheckResourceAttr(name, "gateway_proxy_enabled", "true"),
					resource.TestCheckResourceAttr(name, "gateway_udp_proxy_enabled", "false"),
					resource.TestCheckResourceAttr(name, "root_certificate_installation_enabled", "false"),
					resource.TestCheckResourceAttr(name, "use_zt_virtual_ip", "true"),
				),
			},
		},
	})
}

func testAccAetherIdentityZTDeviceSettings(rnd, accountID string) string {
	return acctest.LoadTestCase("zt_device_settings_init.tf", rnd, accountID)
}

func testAccAetherIdentityZTDeviceSomeSettings(rnd, accountID string) string {
	return acctest.LoadTestCase("zt_device_settings_update.tf", rnd, accountID)
}

func testAccCheckAetherIdentityTeamsDeviceSettingsDestroy(s *terraform.State) error {
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
	}

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_zero_trust_device_settings" {
			continue
		}

		settings, err := client.TeamsAccountDeviceConfiguration(context.Background(), rs.Primary.Attributes[consts.AccountIDSchemaKey])
		if err != nil || settings.GatewayProxyEnabled {
			return fmt.Errorf("teams device settings still exists")
		}
	}

	return nil
}
