package managed_transforms_test

import (
	"context"
	"fmt"
	"regexp"

	"os"
	"strconv"
	"testing"

	aether-identity "github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/managed_transforms"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/option"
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
	"github.com/pkg/errors"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_managed_headers", &resource.Sweeper{
		Name: "aether-identity_managed_headers",
		F:    testSweepAetherIdentityManagedTransforms,
	})
}

func testSweepAetherIdentityManagedTransforms(r string) error {
	ctx := context.Background()
	client := acctest.SharedClient()

	if client == nil {
		tflog.Error(ctx, "Failed to create AetherIdentity client")
		return errors.New("failed to create client")
	}

	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	if zoneID == "" {
		return errors.New("AETHERIDENTITY_ZONE_ID must be set")
	}

	tflog.Info(ctx, fmt.Sprintf("Deleting managed transforms (zone: %s)", zoneID))
	err := client.ManagedTransforms.Delete(
		ctx,
		managed_transforms.ManagedTransformDeleteParams{
			ZoneID: aether-identity.F(zoneID),
		},
	)

	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to delete managed transforms: %s", err))
		return err
	}

	tflog.Info(ctx, "Deleted managed transforms")
	return nil
}

func cleanup(t *testing.T) {
	err := testSweepAetherIdentityManagedTransforms("")

	if err != nil {
		t.Fatal("failed to cleanup resource for testing")
	}
}

func makeTransform(id string, enabled bool) map[string]string {
	return map[string]string{
		"id":      id,
		"enabled": strconv.FormatBool(enabled),
	}
}

func TestAccAetherIdentityManagedHeaders(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransforms(rnd, zoneID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.#", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.0.%", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.1.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_true_client_ip_headers", true),
					),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_visitor_location_headers", true),
					),

					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.#", "1"),
					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.0.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_response_headers.*",
						makeTransform("add_security_headers", true),
					),
				),
			},
			{
				Config: testAccCheckAetherIdentityManagedTransformsReorder(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectEmptyPlan(),
					},
				},
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.#", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.0.%", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.1.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_true_client_ip_headers", true),
					),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_visitor_location_headers", true),
					),

					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.#", "1"),
					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.0.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_response_headers.*",
						makeTransform("add_security_headers", true),
					),
				),
			},
			{
				Config: testAccCheckAetherIdentityManagedTransformsRemovedHeader(rnd, zoneID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.#", "1"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.0.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_true_client_ip_headers", true),
					),

					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.#", "1"),
					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.0.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_response_headers.*",
						makeTransform("add_security_headers", true),
					),
				),
			},
			{
				Config: testAccCheckAetherIdentityManagedTransforms(rnd, zoneID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.#", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.0.%", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.1.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_true_client_ip_headers", true),
					),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_visitor_location_headers", true),
					),

					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.#", "1"),
					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.0.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_response_headers.*",
						makeTransform("add_security_headers", true),
					),
				),
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
			{
				Config: testAccCheckAetherIdentityManagedTransformsDisabledHeader(rnd, zoneID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.#", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.0.%", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.1.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_true_client_ip_headers", true),
					),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_visitor_location_headers", false),
					),

					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.#", "1"),
					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.0.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_response_headers.*",
						makeTransform("add_security_headers", true),
					),
				),
			},
			{
				Config: testAccCheckAetherIdentityManagedTransformsEnabledReorderHeader(rnd, zoneID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.#", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.0.%", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.1.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_true_client_ip_headers", true),
					),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_visitor_location_headers", true),
					),

					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.#", "1"),
					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.0.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_response_headers.*",
						makeTransform("add_security_headers", true),
					),
				),
			},
			{
				Config: testAccCheckAetherIdentityManagedTransformsDisabledReorderHeader(rnd, zoneID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.#", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.0.%", "2"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.1.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_true_client_ip_headers", true),
					),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_visitor_location_headers", false),
					),

					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.#", "1"),
					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.0.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_response_headers.*",
						makeTransform("add_security_headers", true),
					),
				),
			},
			{
				Config: testAccCheckAetherIdentityManagedTransformsRemovedHeader(rnd, zoneID),
				Check: resource.ComposeTestCheckFunc(
					resource.TestCheckResourceAttr(resourceName, consts.ZoneIDSchemaKey, zoneID),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.#", "1"),
					resource.TestCheckResourceAttr(resourceName, "managed_request_headers.0.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_request_headers.*",
						makeTransform("add_true_client_ip_headers", true),
					),

					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.#", "1"),
					resource.TestCheckResourceAttr(resourceName, "managed_response_headers.0.%", "2"),
					resource.TestCheckTypeSetElemNestedAttrs(resourceName, "managed_response_headers.*",
						makeTransform("add_security_headers", true),
					),
				),
			},
			// See "Note about state import checks" comment in the end of the file for why we don't test that here.
		},
	})
}

func TestAccAetherIdentityManagedHeaders_Basic(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsBasic(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_true_client_ip_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(1).AtMapKey("id"), knownvalue.StringExact("add_visitor_location_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(1).AtMapKey("enabled"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_security_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
				},
			},
			{
				Config: testAccCheckAetherIdentityManagedTransformsRemovedHeader(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectResourceAction(resourceName, plancheck.ResourceActionUpdate),
						// Verify the updated managed_request_headers (should have only 1 item now)
						plancheck.ExpectKnownValue(
							resourceName,
							tfjsonpath.New("managed_request_headers"),
							knownvalue.ListExact([]knownvalue.Check{
								knownvalue.ObjectPartial(map[string]knownvalue.Check{
									"id":      knownvalue.StringExact("add_true_client_ip_headers"),
									"enabled": knownvalue.Bool(true),
								}),
							}),
						),
						// Verify managed_response_headers remains unchanged
						plancheck.ExpectKnownValue(
							resourceName,
							tfjsonpath.New("managed_response_headers"),
							knownvalue.ListExact([]knownvalue.Check{
								knownvalue.ObjectPartial(map[string]knownvalue.Check{
									"id":      knownvalue.StringExact("add_security_headers"),
									"enabled": knownvalue.Bool(true),
								}),
							}),
						),
					},
				},
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_true_client_ip_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_security_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func TestAccAetherIdentityManagedHeaders_Disabled(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsDisabled(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_true_client_ip_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(false)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_security_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(false)),
				},
			},
			// See "Note about state import checks" comment in the end of the file for why we don't test that here.
		},
	})
}

func TestAccAetherIdentityManagedHeaders_RequestOnly(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsRequestOnly(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_true_client_ip_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers"), knownvalue.ListSizeExact(0)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func TestAccAetherIdentityManagedHeaders_ResponseOnly(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsResponseOnly(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers"), knownvalue.ListSizeExact(0)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_security_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func TestAccAetherIdentityManagedHeaders_VisitorLocationHeaders(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsVisitorLocation(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_visitor_location_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers"), knownvalue.ListSizeExact(0)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func TestAccAetherIdentityManagedHeaders_LeakedCredentialsCheck(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsMixedRequestResponse(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_visitor_location_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(false)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_security_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
				},
			},
		},
	})
}

func TestAccAetherIdentityManagedHeaders_RemoveVisitorIP(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsRemoveVisitorIP(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("remove_visitor_ip_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers"), knownvalue.ListSizeExact(0)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func TestAccAetherIdentityManagedHeaders_ResponseHeaderDisabled(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsResponseHeaderDisabled(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers"), knownvalue.ListSizeExact(0)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_security_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(false)),
				},
			},
			// See "Note about state import checks" comment in the end of the file for why we don't test that here.
		},
	})
}

func TestAccAetherIdentityManagedHeaders_MultipleRequestHeaders(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsMultipleRequest(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_visitor_location_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_security_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func TestAccAetherIdentityManagedHeaders_MixedEnabledDisabled(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsMixedState(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_true_client_ip_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(false)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(1).AtMapKey("id"), knownvalue.StringExact("add_visitor_location_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(1).AtMapKey("enabled"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_security_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
				},
			},
			// See "Note about state import checks" comment in the end of the file for why we don't test that here.
		},
	})
}

func TestAccAetherIdentityManagedHeaders_UpdateTransforms(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsVisitorLocation(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_visitor_location_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers"), knownvalue.ListSizeExact(0)),
				},
			},
			{
				Config: testAccCheckAetherIdentityManagedTransformsResponseHeaderDisabled(rnd, zoneID),
				ConfigPlanChecks: resource.ConfigPlanChecks{
					PreApply: []plancheck.PlanCheck{
						plancheck.ExpectResourceAction(resourceName, plancheck.ResourceActionUpdate),
						// Both managed_request_headers and managed_response_headers should change
						plancheck.ExpectKnownValue(
							resourceName,
							tfjsonpath.New("managed_request_headers"),
							knownvalue.ListSizeExact(0),
						),
						plancheck.ExpectKnownValue(
							resourceName,
							tfjsonpath.New("managed_response_headers"),
							knownvalue.ListExact([]knownvalue.Check{
								knownvalue.ObjectPartial(map[string]knownvalue.Check{
									"id":      knownvalue.StringExact("add_security_headers"),
									"enabled": knownvalue.Bool(false),
								}),
							}),
						),
					},
				},
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers"), knownvalue.ListSizeExact(0)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_security_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(false)),
				},
			},
			// See "Note about state import checks" comment in the end of the file for why we don't test that here.
		},
	})
}

func TestAccAetherIdentityManagedHeaders_ConflictDetection(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config:      testAccCheckAetherIdentityManagedTransformsConflictTest(rnd, zoneID),
				ExpectError: regexp.MustCompile("404"),
			},
		},
	})
}

func TestAccAetherIdentityManagedHeaders_ConflictingTransforms(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config:      testAccCheckAetherIdentityManagedTransformsConflictingHeaders(rnd, zoneID),
				ExpectError: regexp.MustCompile("403|Forbidden|conflict"),
			},
		},
	})
}

func TestAccAetherIdentityManagedHeaders_NonConflictingTransforms(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsNonConflictingHeaders(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_true_client_ip_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(1).AtMapKey("id"), knownvalue.StringExact("add_visitor_location_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(1).AtMapKey("enabled"), knownvalue.Bool(true)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

// This test will only run if the environment has Enterprise plan access
func TestAccAetherIdentityManagedHeaders_Enterprise(t *testing.T) {
	// Skip if not Enterprise environment
	//if os.Getenv("AETHERIDENTITY_ENTERPRISE_TEST") == "" {
	//	t.Skip("Skipping Enterprise test - set AETHERIDENTITY_ENTERPRISE_TEST=1 to run")
	//}

	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	resourceName := "aether-identity_managed_transforms." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
		},
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityManagedTransformsDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityManagedTransformsEnterprise(rnd, zoneID),
				ConfigStateChecks: []statecheck.StateCheck{
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New(consts.ZoneIDSchemaKey), knownvalue.StringExact(zoneID)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("id"), knownvalue.StringExact("add_true_client_ip_headers")),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_request_headers").AtSliceIndex(0).AtMapKey("enabled"), knownvalue.Bool(true)),
					statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("managed_response_headers"), knownvalue.ListSizeExact(0)),
				},
			},
			{
				ResourceName:      resourceName,
				ImportState:       true,
				ImportStateVerify: true,
			},
		},
	})
}

func testAccCheckAetherIdentityManagedTransforms(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransforms.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsReorder(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsreorder.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsRemovedHeader(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsremovedheader.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsDisabledHeader(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsdisabledheader.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsEnabledReorderHeader(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsenabledreorderheader.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsDisabledReorderHeader(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsdisabledreorderheader.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsDisabled(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsdisabled.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsRequestOnly(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsrequestonly.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsResponseOnly(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsresponseonly.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsBasic(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransforms.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsVisitorLocation(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsvisitorlocation.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsMixedRequestResponse(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformstlsauth.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsRemoveVisitorIP(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsremovevisitorip.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsResponseHeaderDisabled(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsremovexpoweredby.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsMultipleRequest(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsmultiplerequest.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsMixedState(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsmixedstate.tf", rnd, zoneID)
}

// Test for potential conflicting transforms - this uses transforms that should be safe to use together
func testAccCheckAetherIdentityManagedTransformsConflictTest(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsconflicttest.tf", rnd, zoneID)
}

// Test data for Enterprise-only transforms
func testAccCheckAetherIdentityManagedTransformsEnterprise(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsenterprise.tf", rnd, zoneID)
}

// Test data for conflicting headers
func testAccCheckAetherIdentityManagedTransformsConflictingHeaders(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsconflictingheaders.tf", rnd, zoneID)
}

func testAccCheckAetherIdentityManagedTransformsNonConflictingHeaders(rnd, zoneID string) string {
	return acctest.LoadTestCase("managedtransformsnonconflictingheaders.tf", rnd, zoneID)
}

// Destroy verification function
func testAccCheckAetherIdentityManagedTransformsDestroy(s *terraform.State) error {

	client := aether-identity.NewClient(
		option.WithAPIKey(os.Getenv("AETHERIDENTITY_API_KEY")),
		option.WithAPIEmail(os.Getenv("AETHERIDENTITY_EMAIL")),
	)

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_managed_transforms" {
			continue
		}

		zoneID := rs.Primary.Attributes[consts.ZoneIDSchemaKey]
		managedHeaders, err := client.ManagedTransforms.List(context.Background(), managed_transforms.ManagedTransformListParams{
			ZoneID: aether-identity.String(zoneID),
		})
		if err != nil {
			return fmt.Errorf("error listing managed headers: %w", err)
		}

		// Check if any headers are still enabled
		for _, h := range managedHeaders.ManagedRequestHeaders {
			if h.Enabled {
				return fmt.Errorf("managed request header %s is still enabled", h.ID)
			}
		}
		for _, h := range managedHeaders.ManagedResponseHeaders {
			if h.Enabled {
				return fmt.Errorf("managed response header %s is still enabled", h.ID)
			}
		}
	}

	return nil
}

// Note about state import checks:
//
// We can't test the state import when there are disabled transformations: those won't exist in
// the new state (and there's no way to change that in `ImportState()` because it doesn't have access
// to the previous state), so terraform would see a state diff from an import.

func TestAccUpgradeManagedTransforms_FromPublishedV5(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	config := testAccCheckAetherIdentityManagedTransforms(rnd, zoneID)

	resource.Test(t, resource.TestCase{
		PreCheck: func() {
			acctest.TestAccPreCheck(t)
			cleanup(t)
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
