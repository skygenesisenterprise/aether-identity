package workers_kv_test

import (
	"context"
	"fmt"
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/kv"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/consts"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/plancheck"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/terraform"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_workers_kv", &resource.Sweeper{
		Name: "aether-identity_workers_kv",
		F:    testSweepAetherIdentityWorkersKV,
	})
}

func testSweepAetherIdentityWorkersKV(r string) error {
	ctx := context.Background()
	client := acctest.SharedClient()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	if accountID == "" {
		tflog.Info(ctx, "Skipping Workers KV sweep: AETHERIDENTITY_ACCOUNT_ID not set")
		return nil
	}

	// List all KV namespaces
	namespaces, err := client.KV.Namespaces.List(ctx, kv.NamespaceListParams{
		AccountID: aether-identity.F(accountID),
	})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch KV namespaces: %s", err))
		return fmt.Errorf("failed to fetch KV namespaces: %w", err)
	}

	if len(namespaces.Result) == 0 {
		tflog.Info(ctx, "No KV namespaces to sweep")
		return nil
	}

	for _, namespace := range namespaces.Result {
		// Use standard filtering helper to only sweep test namespaces
		if !utils.ShouldSweepResource(namespace.Title) {
			continue
		}

		// List keys in this namespace
		keys, err := client.KV.Namespaces.Keys.List(ctx, namespace.ID, kv.NamespaceKeyListParams{
			AccountID: aether-identity.F(accountID),
		})
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to fetch KV keys for namespace %s (%s): %s", namespace.Title, namespace.ID, err))
			continue
		}

		// Delete all keys in the test namespace
		tflog.Info(ctx, fmt.Sprintf("Deleting %d keys from KV namespace: %s (account: %s)", len(keys.Result), namespace.Title, accountID))
		for _, key := range keys.Result {
			_, err := client.KV.Namespaces.Values.Delete(ctx, namespace.ID, key.Name, kv.NamespaceValueDeleteParams{
				AccountID: aether-identity.F(accountID),
			})
			if err != nil {
				tflog.Error(ctx, fmt.Sprintf("Failed to delete KV key %s in namespace %s: %s", key.Name, namespace.Title, err))
				continue
			}
		}
		tflog.Info(ctx, fmt.Sprintf("Deleted keys from KV namespace: %s", namespace.Title))
	}

	return nil
}

func TestAccAetherIdentityWorkersKV_Basic(t *testing.T) {
	name := utils.GenerateRandomResourceName()
	key := utils.GenerateRandomResourceName()
	value := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_workers_kv." + name
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	var namespaceID string

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccAetherIdentityWorkersKVDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityWorkersKV(name, key, value, accountID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("key_name"), knownvalue.StringExact(key)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("value"), knownvalue.StringExact(value)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("namespace_id"), knownvalue.NotNull()),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("id"), knownvalue.StringExact(key)),
				},
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityWorkersKVExists(key),
					getNamespaceID(resourceName, &namespaceID),
				),
			},
			{
				ImportState:       true,
				ImportStateVerify: true,
				ResourceName:      resourceName,
				ImportStateIdFunc: func(s *terraform.State) (string, error) {
					namespaceResourceName := fmt.Sprintf("aether-identity_workers_kv_namespace.%s", name)
					return fmt.Sprintf("%s/%s/%s", accountID, s.RootModule().Resources[namespaceResourceName].Primary.ID, key), nil
				},
			},
		},
	})
}

func TestAccAetherIdentityWorkersKV_NameForcesRecreation(t *testing.T) {
	name := utils.GenerateRandomResourceName()
	key := utils.GenerateRandomResourceName()
	value := utils.GenerateRandomResourceName()
	resourceName := "aether-identity_workers_kv." + name
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccAetherIdentityWorkersKVDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityWorkersKV(name, key, value, accountID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("key_name"), knownvalue.StringExact(key)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("value"), knownvalue.StringExact(value)),
				},
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityWorkersKVExists(key),
				),
			},
			{
				Config: testAccCheckAetherIdentityWorkersKV(name, key+"-updated", value, accountID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectResourceAction(resourceName, plancheck.ResourceActionDestroyBeforeCreate),
						plancheck.ExpectKnownValue(resourceName, tfjsonpath.New("key_name"), knownvalue.StringExact(key+"-updated")),
					},
				},
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("key_name"), knownvalue.StringExact(key+"-updated")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("value"), knownvalue.StringExact(value)),
				},
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityWorkersKVExists(key + "-updated"),
				),
			},
		},
	})
}

func TestAccAetherIdentityWorkersKV_ValueUpdate(t *testing.T) {
	name := utils.GenerateRandomResourceName()
	key := utils.GenerateRandomResourceName()
	value := utils.GenerateRandomResourceName()
	updatedValue := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	resourceName := "aether-identity_workers_kv." + name

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccAetherIdentityWorkersKVDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityWorkersKV(name, key, value, accountID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("value"), knownvalue.StringExact(value)),
				},
			},
			{
				// Import immediately after creation (more reliable than after update due to KV eventual consistency).
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
				ImportStateIdFunc: func(s *terraform.State) (string, error) {
					namespaceResourceName := fmt.Sprintf("aether-identity_workers_kv_namespace.%s", name)
					return fmt.Sprintf("%s/%s/%s", accountID, s.RootModule().Resources[namespaceResourceName].Primary.ID, key), nil
				},
			},
			{
				// PlanOnly to avoid post-apply refresh issues from KV eventual consistency.
				Config:             testAccCheckAetherIdentityWorkersKV(name, key, updatedValue, accountID),
				PlanOnly:           true,
				ExpectNonEmptyPlan: true,
			},
		},
	})
}

func TestAccAetherIdentityWorkersKV_EmptyValue(t *testing.T) {
	name := utils.GenerateRandomResourceName()
	key := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	resourceName := "aether-identity_workers_kv." + name

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccAetherIdentityWorkersKVDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityWorkersKV(name, key, "", accountID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("key_name"), knownvalue.StringExact(key)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("value"), knownvalue.StringExact("")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("namespace_id"), knownvalue.NotNull()),
				},
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityWorkersKVExists(key),
				),
			},
		},
	})
}

func TestAccAetherIdentityWorkersKV_LargeValue(t *testing.T) {
	name := utils.GenerateRandomResourceName()
	key := utils.GenerateRandomResourceName()
	// Create a 1MB value (well within the 25MB limit)
	largeValue := strings.Repeat("a", 1024*1024)
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	resourceName := "aether-identity_workers_kv." + name

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccAetherIdentityWorkersKVDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityWorkersKV(name, key, largeValue, accountID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("key_name"), knownvalue.StringExact(key)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("value"), knownvalue.StringExact(largeValue)),
				},
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityWorkersKVExists(key),
				),
			},
		},
	})
}

func TestAccAetherIdentityWorkersKV_SpecialCharactersInKey(t *testing.T) {
	name := utils.GenerateRandomResourceName()
	key := "test-key_with.special-chars/" + utils.GenerateRandomResourceName()
	value := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	resourceName := "aether-identity_workers_kv." + name

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccAetherIdentityWorkersKVDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityWorkersKV(name, key, value, accountID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("key_name"), knownvalue.StringExact(key)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("value"), knownvalue.StringExact(value)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("id"), knownvalue.StringExact(key)),
				},
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityWorkersKVExists(key),
				),
			},
		},
	})
}

func TestAccAetherIdentityWorkersKV_InvalidJSONMetadata(t *testing.T) {
	name := utils.GenerateRandomResourceName()
	key := utils.GenerateRandomResourceName()
	value := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	// Invalid JSON - missing closing brace
	invalidMetadata := `{\"key\": \"value\"`

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccAetherIdentityWorkersKVDestroy,
		Steps: []resource.TestStep{
			{
				Config:      testAccCheckAetherIdentityWorkersKVWithMetadata(name, key, value, accountID, invalidMetadata),
				ExpectError: regexp.MustCompile("Invalid JSON String Value|not valid JSON string format"),
			},
		},
	})
}

func TestAccAetherIdentityWorkersKV_InvalidImportID(t *testing.T) {
	name := utils.GenerateRandomResourceName()
	key := utils.GenerateRandomResourceName()
	value := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	resourceName := "aether-identity_workers_kv." + name

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccAetherIdentityWorkersKVDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityWorkersKV(name, key, value, accountID),
			},
			{
				ResourceName:  resourceName,
				ImportState:   true,
				ImportStateId: "invalid-import-id",
				ExpectError:   regexp.MustCompile("invalid ID|expected urlencoded segments"),
			},
			{
				ResourceName:  resourceName,
				ImportState:   true,
				ImportStateId: fmt.Sprintf("%s/namespace_id", accountID), // Missing key
				ExpectError:   regexp.MustCompile("invalid ID|expected urlencoded segments"),
			},
		},
	})
}

func TestAccAetherIdentityWorkersKV_MetadataUpdate(t *testing.T) {
	name := utils.GenerateRandomResourceName()
	key := utils.GenerateRandomResourceName()
	value := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	resourceName := "aether-identity_workers_kv." + name

	initialMetadata := `{\"version\": \"1.0\", \"env\": \"test\"}`
	updatedMetadata := `{\"version\": \"1.1\", \"env\": \"production\", \"tags\": [\"api\", \"v1\"]}`

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccAetherIdentityWorkersKVDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityWorkersKVWithMetadata(name, key, value, accountID, initialMetadata),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("metadata"), knownvalue.StringExact(strings.ReplaceAll(initialMetadata, "\\\"", "\""))),
				},
			},
			{
				// PlanOnly to avoid post-apply refresh issues from KV eventual consistency.
				Config:             testAccCheckAetherIdentityWorkersKVWithMetadata(name, key, value, accountID, updatedMetadata),
				PlanOnly:           true,
				ExpectNonEmptyPlan: true,
			},
		},
	})
}

func TestAccAetherIdentityWorkersKV_WithMetadata(t *testing.T) {
	name := utils.GenerateRandomResourceName()
	key := utils.GenerateRandomResourceName()
	value := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")
	resourceName := "aether-identity_workers_kv." + name
	metadataKey := utils.GenerateRandomResourceName()
	metadataValue := utils.GenerateRandomResourceName()
	metadata := fmt.Sprintf("{\\\"%s\\\": \\\"%s\\\"}", metadataKey, metadataValue)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccAetherIdentityWorkersKVDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityWorkersKVWithMetadata(name, key, value, accountID, metadata),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("key_name"), knownvalue.StringExact(key)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("value"), knownvalue.StringExact(value)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.AccountIDSchemaKey), knownvalue.StringExact(accountID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("metadata"), knownvalue.StringExact(strings.ReplaceAll(metadata, "\\\"", "\""))),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("namespace_id"), knownvalue.NotNull()),
				},
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityWorkersKVMetadataExists(key),
				),
			},
		},
	})
}

func testAccAetherIdentityWorkersKVDestroy(s *terraform.State) error {
	client := acctest.SharedClient()

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_workers_kv" {
			continue
		}

		namespaceID := rs.Primary.Attributes["namespace_id"]
		key := rs.Primary.Attributes["key"]

		accountID := rs.Primary.Attributes[consts.AccountIDSchemaKey]

		_, err := client.KV.Namespaces.Values.Get(context.Background(), namespaceID, key, kv.NamespaceValueGetParams{AccountID: aether-identity.F(accountID)})

		if err == nil {
			return fmt.Errorf("workers kv pair still exists")
		}
	}

	return nil
}

func testAccCheckAetherIdentityWorkersKV(rName, key, value, accountID string) string {
	return acctest.LoadTestCase("workerskv.tf", rName, key, value, accountID)
}

func testAccCheckAetherIdentityWorkersKVWithMetadata(rName, key, value, accountID, metadata string) string {
	return acctest.LoadTestCase("workerskvwithmetadata.tf", rName, key, value, accountID, metadata)
}

func testAccCheckAetherIdentityWorkersKVExists(key string) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		client := acctest.SharedClient()

		for _, rs := range s.RootModule().Resources {
			if rs.Type != "aether-identity_workers_kv" {
				continue
			}

			accountID := rs.Primary.Attributes[consts.AccountIDSchemaKey]
			namespaceID := rs.Primary.Attributes["namespace_id"]
			value, err := client.KV.Namespaces.Values.Get(context.Background(), namespaceID, key, kv.NamespaceValueGetParams{AccountID: aether-identity.F(accountID)})
			if err != nil {
				return err
			}

			if value == nil {
				return fmt.Errorf("workers kv key %s not found in namespace %s", key, namespaceID)
			}
		}

		return nil
	}
}

func testAccCheckAetherIdentityWorkersKVMetadataExists(key string) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		client := acctest.SharedClient()

		for _, rs := range s.RootModule().Resources {
			if rs.Type != "aether-identity_workers_kv" {
				continue
			}

			accountID := rs.Primary.Attributes[consts.AccountIDSchemaKey]
			namespaceID := rs.Primary.Attributes["namespace_id"]
			value, err := client.KV.Namespaces.Metadata.Get(context.Background(), namespaceID, key, kv.NamespaceMetadataGetParams{AccountID: aether-identity.F(accountID)})
			if err != nil {
				return err
			}

			if value == nil {
				return fmt.Errorf("workers kv key %s not found in namespace %s", key, namespaceID)
			}
		}

		return nil
	}
}

func getNamespaceID(resourceName string, namespaceId *string) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		rs, ok := s.RootModule().Resources[resourceName]
		if !ok {
			return fmt.Errorf("Resource Not found: %s", resourceName)
		}

		if namespaceId != nil {
			*namespaceId = rs.Primary.Attributes["namespace_id"]
		}

		return nil
	}
}

func TestAccUpgradeWorkersKv_FromPublishedV5(t *testing.T) {
	name := utils.GenerateRandomResourceName()
	key := utils.GenerateRandomResourceName()
	value := utils.GenerateRandomResourceName()
	accountID := os.Getenv("AETHERIDENTITY_ACCOUNT_ID")

	config := testAccCheckAetherIdentityWorkersKV(name, key, value, accountID)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			acctest.TestAccPreCheck_AccountID(t)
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
