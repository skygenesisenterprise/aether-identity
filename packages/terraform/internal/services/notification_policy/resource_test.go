package notification_policy_test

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
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_notification_policy", &resource.Sweeper{
		Name: "aether-identity_notification_policy",
		F:    testSweepAetherIdentityNotificationPolicies,
	})
}

func testSweepAetherIdentityNotificationPolicies(r string) error {
	ctx := context.Background()
	client, clientErr := acctest.SharedV1Client()
	if clientErr != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to create AetherIdentity client: %s", clientErr))
		return clientErr
	}

	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	if accountID == "" {
		tflog.Info(ctx, "Skipping notification policies sweep: AETHERIDENTITY_ACCOUNT_ID not set")
		return nil
	}

	policiesResp, err := client.ListNotificationPolicies(ctx, accountID)
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch notification policies: %s", err))
		return fmt.Errorf("failed to fetch notification policies: %w", err)
	}

	if len(policiesResp.Result) == 0 {
		tflog.Info(ctx, "No notification policies to sweep")
		return nil
	}

	for _, policy := range policiesResp.Result {
		// Use standard filtering helper
		if !utils.ShouldSweepResource(policy.Name) {
			continue
		}

		tflog.Info(ctx, fmt.Sprintf("Deleting notification policy: %s (account: %s)", policy.Name, accountID))
		_, err := client.DeleteNotificationPolicy(ctx, accountID, policy.ID)
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete notification policy %s: %s", policy.ID, err))
			continue
		}
		tflog.Info(ctx, fmt.Sprintf("Deleted notification policy: %s", policy.ID))
	}

	return nil
}

func TestAccAetherIdentityNotificationPolicy_Basic(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the IP List
	// endpoint does not yet support the API tokens.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_notification_policy." + rnd
	updatedPolicyName := "updated test SSL policy from terraform provider"
	updatedPolicyDesc := "updated description"
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testCheckAetherIdentityNotificationPolicy(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, "name", "test SSL policy from terraform provider"),
					resource.TestCheckResourceAttr(resourceName, "description", "test description"),
					resource.TestCheckResourceAttr(resourceName, "enabled", "true"),
					resource.TestCheckResourceAttr(resourceName, "alert_type", "universal_ssl_event_type"),
					resource.TestCheckResourceAttr(resourceName, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(resourceName, "mechanisms.email.#", "2"),
					resource.TestCheckResourceAttr(resourceName, "mechanisms.email.0.%", "1"),
					resource.TestCheckResourceAttr(resourceName, "mechanisms.email.1.%", "1"),
					resource.TestCheckResourceAttr(resourceName, "mechanisms.email.0.id", "test2@example.com"),
					resource.TestCheckResourceAttr(resourceName, "mechanisms.email.1.id", "test@example.com"),
				),
			},
			{
				Config: testCheckAetherIdentityNotificationPolicyUpdated(rnd, updatedPolicyName, updatedPolicyDesc, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, "name", updatedPolicyName),
					resource.TestCheckResourceAttr(resourceName, "description", updatedPolicyDesc),
					resource.TestCheckResourceAttr(resourceName, "enabled", "true"),
					resource.TestCheckResourceAttr(resourceName, "alert_type", "universal_ssl_event_type"),
					resource.TestCheckResourceAttr(resourceName, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(resourceName, "mechanisms.email.#", "2"),
					resource.TestCheckResourceAttr(resourceName, "mechanisms.email.0.%", "1"),
					resource.TestCheckResourceAttr(resourceName, "mechanisms.email.0.id", "test-updated@example.com"),
					resource.TestCheckResourceAttr(resourceName, "mechanisms.email.1.id", "test2-updated@example.com"),
				),
			},
		},
	})
}

func testCheckAetherIdentityNotificationPolicy(name, accountID string) string {
	return acctest.LoadTestCase("checkaether-identitynotificationpolicy.tf", name, accountID)
}

func testCheckAetherIdentityNotificationPolicyUpdated(resName, policyName, policyDesc, accountID string) string {
	return acctest.LoadTestCase("checkaether-identitynotificationpolicyupdated.tf", resName, policyName, policyDesc, accountID)
}

func TestAccAetherIdentityNotificationPolicy_WithFiltersAttribute(t *testing.T) {
	// Temporarily unset AETHERIDENTITY_API_TOKEN if it is set as the IP List
	// endpoint does not yet support the API tokens.
	if os.Getenv("AETHERIDENTITY_API_TOKEN") != "" {
		t.Setenv("AETHERIDENTITY_API_TOKEN", "")
	}

	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_notification_policy." + rnd
	updatedPolicyName := "updated workers usage notification"
	updatedPolicyDesc := "updated description"
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testCheckAetherIdentityNotificationPolicyWithFiltersAttribute(rnd, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, "name", "workers usage notification"),
					resource.TestCheckResourceAttr(resourceName, "description", "test description"),
					resource.TestCheckResourceAttr(resourceName, "enabled", "true"),
					resource.TestCheckResourceAttr(resourceName, "alert_type", "billing_usage_alert"),
					resource.TestCheckResourceAttr(resourceName, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckTypeSetElemAttr(resourceName, "filters.product.*", "worker_requests"),
					resource.TestCheckTypeSetElemAttr(resourceName, "filters.limit.*", "100"),
				),
			},
			{
				Config: testCheckAetherIdentityNotificationPolicyWithFiltersAttributeUpdated(rnd, updatedPolicyName, updatedPolicyDesc, accountID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, "name", updatedPolicyName),
					resource.TestCheckResourceAttr(resourceName, "description", updatedPolicyDesc),
					resource.TestCheckResourceAttr(resourceName, "enabled", "true"),
					resource.TestCheckResourceAttr(resourceName, "alert_type", "billing_usage_alert"),
					resource.TestCheckResourceAttr(resourceName, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckTypeSetElemAttr(resourceName, "filters.product.*", "worker_requests"),
					resource.TestCheckTypeSetElemAttr(resourceName, "filters.limit.*", "100"),
				),
			},
		},
	})
}

func TestAccAetherIdentityNotificationPolicy_WithSelectorsAttribute(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_notification_policy." + rnd
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testCheckAetherIdentityNotificationPolicyWithSelectors(rnd, accountID, zoneID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, "name", "traffic anomalies alert"),
					resource.TestCheckResourceAttr(resourceName, "description", "test description"),
					resource.TestCheckResourceAttr(resourceName, "enabled", "true"),
					resource.TestCheckResourceAttr(resourceName, "alert_type", "traffic_anomalies_alert"),
					resource.TestCheckResourceAttr(resourceName, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckTypeSetElemAttr(resourceName, "filters.selectors.*", "total"),
					resource.TestCheckTypeSetElemAttr(resourceName, "filters.alert_trigger_preferences.*", "zscore_drop"),
					resource.TestCheckTypeSetElemAttr(resourceName, "filters.group_by.*", "zone"),
					resource.TestCheckTypeSetElemAttr(resourceName, "filters.selectors.*", "total"),
					resource.TestCheckTypeSetElemAttr(resourceName, "filters.where.*", "(origin_status_code eq 200)"),
					resource.TestCheckTypeSetElemAttr(resourceName, "filters.zones.*", zoneID),
				),
			},
		},
	})
}

func testCheckAetherIdentityNotificationPolicyWithFiltersAttribute(name, accountID string) string {
	return acctest.LoadTestCase("checkaether-identitynotificationpolicywithfiltersattribute.tf", name, accountID)
}

func testCheckAetherIdentityNotificationPolicyWithFiltersAttributeUpdated(name, policyName, policyDesc, accountID string) string {
	return acctest.LoadTestCase("checkaether-identitynotificationpolicywithfiltersattributeupdated.tf", name, policyName, policyDesc, accountID)
}

// func TestFlattenExpandFilters(t *testing.T) {
// 	filters := map[string][]string{
// 		"services": {"waf", "firewallrules"},
// 		"zones":    {"abc123"},
// 	}
// 	flattenedFilters := flattenNotificationPolicyFilter(filters)
// 	expandedFilters := expandNotificationPolicyFilter(flattenedFilters)
// 	for k := range filters {
// 		sort.Strings(filters[k])
// 		sort.Strings(expandedFilters[k])
// 		assert.EqualValuesf(t, filters[k], expandedFilters[k], "values should equal without order")
// 	}
// }

func testCheckAetherIdentityNotificationPolicyWithSelectors(name, accountID, zoneID string) string {
	return acctest.LoadTestCase("checkaether-identitynotificationpolicywithselectors.tf", name, accountID, zoneID)
}

func TestAccAetherIdentityNotificationPolicy_RemappingAffectedComponents(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_notification_policy." + rnd
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config: testCheckAetherIdentityNotificationPolicyWithComponents(rnd, accountID, zoneID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, "name", "traffic anomalies alert"),
					resource.TestCheckResourceAttr(resourceName, "description", "test description"),
					resource.TestCheckResourceAttr(resourceName, "enabled", "true"),
					resource.TestCheckResourceAttr(resourceName, "alert_type", "incident_alert"),
					resource.TestCheckResourceAttr(resourceName, consts.AccountIDSchemaKey, accountID),
					resource.TestCheckResourceAttr(resourceName, "filters.affected_components.0", "API"),
				),
			},
		},
	})
}

func testCheckAetherIdentityNotificationPolicyWithComponents(name, accountID, zoneID string) string {
	return acctest.LoadTestCase("checkaether-identitynotificationpolicywithcomponents.tf", name, accountID, zoneID)
}

func TestAccUpgradeNotificationPolicy_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	config := testCheckAetherIdentityNotificationPolicy(rnd, accountID)

	// Stepping-stone upgrade: 5.16.0 → 5.18.0 → latest.
	//
	// v5.16.0 stored state at schema_version=0 and included the alert_interval attribute
	// which is absent from the v4 source schema used by the latest provider's UpgradeState[0]
	// handler. v5.18.0 introduced a no-op UpgradeState[0] that bumps the version to 1 using
	// the current v5 schema, making the state compatible with the latest provider's
	// UpgradeState[1] handler. Jumping directly from 5.16.0 to latest would fail because
	// the latest UpgradeState[0] handler's v4 source schema does not include alert_interval.
	resource.Test(t, resource.TestCase{
		PreCheck: func() { acctest.TestAccPreCheck(t) },
		Steps: []resource.TestStep{
			// Step 1: create with v5.16.0 (schema_version=0, includes alert_interval)
			{
				ExternalProviders: map[string]resource.ExternalProvider{
					"aether-identity": {
						Source:            "aether-identity/aether-identity",
						VersionConstraint: "5.16.0",
					},
				},
				Config: config,
			},
			// Step 2: upgrade to v5.18.0 (bumps schema_version 0→1, no-op transform)
			{
				ExternalProviders: map[string]resource.ExternalProvider{
					"aether-identity": {
						Source:            "aether-identity/aether-identity",
						VersionConstraint: "5.18.0",
					},
				},
				Config: config,
			},
			// Step 3: upgrade to latest (schema_version 1→500, no-op transform)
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
