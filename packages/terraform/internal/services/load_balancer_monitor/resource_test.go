package load_balancer_monitor_test

import (
	"context"
	"fmt"
	"os"
	"regexp"
	"testing"
	"time"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go"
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
	resource.AddTestSweepers("aether-identity_load_balancer_monitor", &resource.Sweeper{
		Name: "aether-identity_load_balancer_monitor",
		F:    testSweepAetherIdentityLoadBalancerMonitors,
	})
}

func testSweepAetherIdentityLoadBalancerMonitors(r string) error {
	ctx := context.Background()
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to create AetherIdentity client: %s", clientErr))
	}

	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	if accountID == "" {
		tflog.Info(ctx, "Skipping load balancer monitors sweep: AETHERIDENTITY_ACCOUNT_ID not set")
		return nil
	}

	monitors, err := client.ListLoadBalancerMonitors(ctx, aether-identity.AccountIdentifier(accountID), aether-identity.ListLoadBalancerMonitorParams{})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch AetherIdentity Load Balancer Monitors: %s", err))
	}

	if len(monitors) == 0 {
		tflog.Debug(ctx, "[DEBUG] No AetherIdentity Load Balancer Monitors to sweep")
		return nil
	}

	for _, monitor := range monitors {
		// Use standard filtering helper - check Description field for test resource names
		if monitor.Description != "" && !utils.ShouldSweepResource(monitor.Description) {
			continue
		}

		tflog.Info(ctx, fmt.Sprintf("Deleting AetherIdentity Load Balancer Monitor: %s (%s)", monitor.Description, monitor.ID))
		err := client.DeleteLoadBalancerMonitor(ctx, aether-identity.AccountIdentifier(accountID), monitor.ID)
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete Load Balancer Monitor %s (%s): %s", monitor.Description, monitor.ID, err))
			continue
		}
		tflog.Info(ctx, fmt.Sprintf("Deleted Load Balancer Monitor: %s (%s)", monitor.Description, monitor.ID))
	}

	return nil
}

func TestAccAetherIdentityLoadBalancerMonitor_Basic(t *testing.T) {
	testStartTime := time.Now().UTC()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	rnd := utils.GenerateRandomResourceName()
	var loadBalancerMonitor aether-identity.LoadBalancerMonitor
	name := "aether-identity_load_balancer_monitor." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerMonitorDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigBasic(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					// dont check that specified values are set, this will be evident by lack of plan diff
					// some values will get empty values
					resource.TestCheckResourceAttr(name, "header.%", "0"),
					// also expect api to generate some values
					testAccCheckAetherIdentityLoadBalancerMonitorDates(name, &loadBalancerMonitor, testStartTime),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancerMonitor_FullySpecified(t *testing.T) {
	var loadBalancerMonitor aether-identity.LoadBalancerMonitor
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer_monitor." + rnd
	zoneName := os.Getenv("AETHERIDENTITY_DOMAIN")
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerMonitorDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigFullySpecified(zoneName, accountID, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					// checking our overrides of default values worked
					resource.TestCheckResourceAttr(name, "path", "/custom"),
					resource.TestCheckResourceAttr(name, "header.%", "2"),
					resource.TestCheckResourceAttr(name, "retries", "5"),
					resource.TestCheckResourceAttr(name, "consecutive_up", "2"),
					resource.TestCheckResourceAttr(name, "consecutive_down", "2"),
					resource.TestCheckResourceAttr(name, "port", "8080"),
					resource.TestCheckResourceAttr(name, "expected_body", "dead"),
					resource.TestCheckResourceAttr(name, "probe_zone", zoneName),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancerMonitor_EmptyExpectedBody(t *testing.T) {
	var loadBalancerMonitor aether-identity.LoadBalancerMonitor
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	name := fmt.Sprintf("aether-identity_load_balancer_monitor.%s", rnd)

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerMonitorDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigEmptyExpectedBody(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					// checking empty string value passes all validations and created
					resource.TestCheckResourceAttr(name, "expected_body", ""),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancerMonitor_TcpFullySpecified(t *testing.T) {
	var loadBalancerMonitor aether-identity.LoadBalancerMonitor
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	name := "aether-identity_load_balancer_monitor.test"

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerMonitorDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigTcpFullySpecified(accountID),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					// checking our overrides of default values worked
					resource.TestCheckResourceAttr(name, "retries", "5"),
					resource.TestCheckResourceAttr(name, "port", "8080"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancerMonitor_PremiumTypes(t *testing.T) {
	var loadBalancerMonitor aether-identity.LoadBalancerMonitor
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	name := fmt.Sprintf("aether-identity_load_balancer_monitor.%s", rnd)

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerMonitorDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigUDPICMP(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					// check we can create one of the correct type
					resource.TestCheckResourceAttr(name, "type", "udp_icmp"),
				),
			},
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigICMPPing(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					// check we can create one of the correct type
					resource.TestCheckResourceAttr(name, "type", "icmp_ping"),
				),
			},
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigSMTP(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					// checking our overrides of default values worked
					resource.TestCheckResourceAttr(name, "type", "smtp"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancerMonitor_NoRequired(t *testing.T) {
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config:      testAccCheckAetherIdentityLoadBalancerMonitorConfigMissingRequired(accountID),
				ExpectError: regexp.MustCompile(regexp.QuoteMeta("failed to make http request")),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancerMonitor_Update(t *testing.T) {
	var loadBalancerMonitor aether-identity.LoadBalancerMonitor
	var initialId string
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	zoneName := os.Getenv("AETHERIDENTITY_DOMAIN")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer_monitor." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerMonitorDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigBasic(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
				),
			},
			{
				PreConfig: func() {
					initialId = loadBalancerMonitor.ID
				},
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigFullySpecified(zoneName, accountID, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					func(state *terraform.State) error {
						if initialId != loadBalancerMonitor.ID {
							return fmt.Errorf("wanted update but monitor got recreated (id changed %q -> %q)", initialId, loadBalancerMonitor.ID)
						}
						return nil
					},
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancerMonitor_ConsecutiveUpDownDrift(t *testing.T) {
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer_monitor." + rnd
	var loadBalancerMonitor aether-identity.LoadBalancerMonitor

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerMonitorDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigWithConsecutiveValues(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(name, "consecutive_up", "0"),
					resource.TestCheckResourceAttr(name, "consecutive_down", "0"),
					resource.TestCheckResourceAttr(name, "port", "0"),
				),
			},
			{
				Config:             testAccCheckAetherIdentityLoadBalancerMonitorConfigWithConsecutiveValues(rnd, accountID),
				ExpectNonEmptyPlan: false,
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancerMonitor_NonZeroConsecutiveValuesDrift(t *testing.T) {
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_load_balancer_monitor." + rnd
	var loadBalancerMonitor aether-identity.LoadBalancerMonitor

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerMonitorDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigWithNonZeroConsecutiveValues(rnd, accountID, "Initial description"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(name, "consecutive_up", "2"),
					resource.TestCheckResourceAttr(name, "consecutive_down", "2"),
					resource.TestCheckResourceAttr(name, "port", "8080"),
					resource.TestCheckResourceAttr(name, "description", "Initial description"),
				),
			},
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigWithNonZeroConsecutiveValues(rnd, accountID, "Updated description"),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityLoadBalancerMonitorExists(name, &loadBalancerMonitor),
					resource.TestCheckResourceAttr(name, "description", "Updated description"),
					resource.TestCheckResourceAttr(name, "consecutive_up", "2"),
					resource.TestCheckResourceAttr(name, "consecutive_down", "2"),
					resource.TestCheckResourceAttr(name, "port", "8080"),
				),
			},
		},
	})
}

func TestAccAetherIdentityLoadBalancerMonitor_ChangingHeadersCauseReplacement(t *testing.T) {
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	rnd := utils.GenerateRandomResourceName()
	name := fmt.Sprintf("aether-identity_load_balancer_monitor.%s", rnd)

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityLoadBalancerMonitorDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigWithHeaders(rnd, domain, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(name, "header.Header.0", "Host"),
					resource.TestCheckResourceAttr(name, "header.Values.0", domain),
				),
			},
			{
				Config: testAccCheckAetherIdentityLoadBalancerMonitorConfigWithHeaders(rnd, fmt.Sprintf("%s.%s", rnd, domain), accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(name, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(name, "header.Header.0", "Host"),
					resource.TestCheckResourceAttr(name, "header.Values.0", fmt.Sprintf("%s.%s", rnd, domain)),
				),
			},
		},
	})
}

func testAccCheckAetherIdentityLoadBalancerMonitorDestroy(s *terraform.State) error {
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
	}

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_load_balancer_monitor" {
			continue
		}

		_, err := client.GetLoadBalancerMonitor(context.Background(), aether-identity.AccountIdentifier(os.Getenv("AETHERIDENTITY_ACCOUNT_ID")), rs.Primary.ID)
		if err == nil {
			return fmt.Errorf("Load balancer monitor still exists")
		}
	}

	return nil
}

func testAccCheckAetherIdentityLoadBalancerMonitorExists(n string, load *aether-identity.LoadBalancerMonitor) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		rs, ok := s.RootModule().Resources[n]
		if !ok {
			return fmt.Errorf("not found: %s", n)
		}

		if rs.Primary.ID == "" {
			return fmt.Errorf("No Load Balancer Monitor ID is set")
		}

		client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
		if clientErr != nil {
			tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
		}
		foundLoadBalancerMonitor, err := client.GetLoadBalancerMonitor(context.Background(), aether-identity.AccountIdentifier(os.Getenv("AETHERIDENTITY_ACCOUNT_ID")), rs.Primary.ID)
		if err != nil {
			return err
		}

		*load = foundLoadBalancerMonitor

		return nil
	}
}

func testAccCheckAetherIdentityLoadBalancerMonitorDates(n string, loadBalancerMonitor *aether-identity.LoadBalancerMonitor, testStartTime time.Time) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		rs, _ := s.RootModule().Resources[n]

		for timeStampAttr, serverVal := range map[string]time.Time{"created_on": *loadBalancerMonitor.CreatedOn, "modified_on": *loadBalancerMonitor.ModifiedOn} {
			timeStamp, err := time.Parse(time.RFC3339Nano, rs.Primary.Attributes[timeStampAttr])
			if err != nil {
				return err
			}

			if timeStamp != serverVal {
				return fmt.Errorf("state value of %s: %s is different than server created value: %s", timeStampAttr, rs.Primary.Attributes[timeStampAttr], serverVal.Format(time.RFC3339Nano))
			}

			// check retrieved values are reasonable
			// note this could fail if local time is out of sync with server time
			if timeStamp.Before(testStartTime) {
				return fmt.Errorf("state value of %s: %s should be greater than test start time: %s", timeStampAttr, timeStamp.Format(time.RFC3339Nano), testStartTime.Format(time.RFC3339Nano))
			}
		}

		return nil
	}
}

func testAccCheckAetherIdentityLoadBalancerMonitorConfigBasic(rnd, accountID string) string {
	return acctest.LoadTestCase("loadbalancermonitorconfigbasic.tf", rnd, accountID)
}

func testAccCheckAetherIdentityLoadBalancerMonitorConfigFullySpecified(zoneName, accountID, rnd string) string {
	return acctest.LoadTestCase("loadbalancermonitorconfigfullyspecified.tf", zoneName, accountID, rnd)
}

func testAccCheckAetherIdentityLoadBalancerMonitorConfigWithHeaders(rnd, hostname, accountID string) string {
	return acctest.LoadTestCase("loadbalancermonitorconfigwithheaders.tf", rnd, hostname, accountID)
}

func testAccCheckAetherIdentityLoadBalancerMonitorConfigEmptyExpectedBody(resourceName, accountID string) string {
	return acctest.LoadTestCase("loadbalancermonitorconfigemptyexpectedbody.tf", resourceName, accountID)
}

func testAccCheckAetherIdentityLoadBalancerMonitorConfigTcpFullySpecified(accountID string) string {
	return acctest.LoadTestCase("loadbalancermonitorconfigtcpfullyspecified.tf", accountID)
}

func testAccCheckAetherIdentityLoadBalancerMonitorConfigUDPICMP(resourceName, accountID string) string {
	return acctest.LoadTestCase("loadbalancermonitorconfigudpicmp.tf", resourceName, accountID)
}

func testAccCheckAetherIdentityLoadBalancerMonitorConfigICMPPing(resourceName, accountID string) string {
	return acctest.LoadTestCase("loadbalancermonitorconfigicmpping.tf", resourceName, accountID)
}

func testAccCheckAetherIdentityLoadBalancerMonitorConfigSMTP(resourceName, accountID string) string {
	return acctest.LoadTestCase("loadbalancermonitorconfigsmtp.tf", resourceName, accountID)
}

func testAccCheckAetherIdentityLoadBalancerMonitorConfigWithConsecutiveValues(rnd, accountID string) string {
	return acctest.LoadTestCase("loadbalancermonitorconfigwithconsecutivevalues.tf", rnd, accountID)
}

func testAccCheckAetherIdentityLoadBalancerMonitorConfigWithNonZeroConsecutiveValues(rnd, accountID, description string) string {
	return acctest.LoadTestCase("loadbalancermonitorconfigwithnonzeroconsecutivevalues.tf", rnd, accountID, description)
}

func testAccCheckAetherIdentityLoadBalancerMonitorConfigMissingRequired(accountID string) string {
	return acctest.LoadTestCase("loadbalancermonitorconfigmissingrequired.tf", accountID)
}

func TestAccUpgradeLoadBalancerMonitor_FromPublishedV5(t *testing.T) {
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	rnd := utils.GenerateRandomResourceName()

	config := testAccCheckAetherIdentityLoadBalancerMonitorConfigBasic(rnd, accountID)

	resource.Test(t, resource.TestCase{
		PreCheck: func() { acctest.TestAccPreCheck(t) },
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
