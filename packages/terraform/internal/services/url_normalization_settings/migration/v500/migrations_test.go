package v500_test

import (
	_ "embed"
	"fmt"
	"os"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
	"github.com/hashicorp/terraform-plugin-testing/knownvalue"
	"github.com/hashicorp/terraform-plugin-testing/statecheck"
	"github.com/hashicorp/terraform-plugin-testing/tfjsonpath"
)

var (
	currentProviderVersion = internal.PackageVersion // Current v5 release
)

// Embed migration test configuration files
//
//go:embed testdata/v4_aether-identity_incoming.tf
var v4AetherIdentityIncomingConfig string

//go:embed testdata/v5_aether-identity_incoming.tf
var v5AetherIdentityIncomingConfig string

//go:embed testdata/v4_rfc3986_both.tf
var v4RFC3986BothConfig string

//go:embed testdata/v5_rfc3986_both.tf
var v5RFC3986BothConfig string

//go:embed testdata/v4_aether-identity_none.tf
var v4AetherIdentityNoneConfig string

//go:embed testdata/v5_aether-identity_none.tf
var v5AetherIdentityNoneConfig string

// TestMigrateURLNormalizationSettings_AetherIdentityIncoming tests migration with type=aether-identity, scope=incoming
func TestMigrateURLNormalizationSettings_AetherIdentityIncoming(t *testing.T) {
	testCases := []struct {
		name     string
		version  string
		configFn func(rnd, zoneID string) string
	}{
		{
			name:    "from_v4_latest",
			version: acctest.GetLastV4Version(),
			configFn: func(rnd, zoneID string) string {
				return fmt.Sprintf(v4AetherIdentityIncomingConfig, rnd, zoneID)
			},
		},
		{
			name:    "from_v5",
			version: currentProviderVersion,
			configFn: func(rnd, zoneID string) string {
				return fmt.Sprintf(v5AetherIdentityIncomingConfig, rnd, zoneID)
			},
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			rnd := utils.GenerateRandomResourceName()
			resourceName := "aether-identity_url_normalization_settings." + rnd
			zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
			tmpDir := t.TempDir()
			testConfig := tc.configFn(rnd, zoneID)
			sourceVer, targetVer := acctest.InferMigrationVersions(tc.version)

			resource.Test(t, resource.TestCase{
				PreCheck: func() {
					acctest.TestAccPreCheck(t)
					acctest.TestAccPreCheck_ZoneID(t)
				},
				WorkingDir: tmpDir,
				Steps: append([]resource.TestStep{
					{
						ExternalProviders: map[string]resource.ExternalProvider{
							"aether-identity": {
								Source:            "aether-identity/aether-identity",
								VersionConstraint: tc.version,
							},
						},
						Config: testConfig,
					},
				},
					acctest.MigrationV2TestStepWithPlan(t, testConfig, tmpDir, tc.version, sourceVer, targetVer, []statecheck.StateCheck{
						statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("zone_id"), knownvalue.StringExact(zoneID)),
						statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("type"), knownvalue.StringExact("aether-identity")),
						statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("scope"), knownvalue.StringExact("incoming")),
					})...),
			})
		})
	}
}

// TestMigrateURLNormalizationSettings_RFC3986Both tests migration with type=rfc3986, scope=both
func TestMigrateURLNormalizationSettings_RFC3986Both(t *testing.T) {
	testCases := []struct {
		name     string
		version  string
		configFn func(rnd, zoneID string) string
	}{
		{
			name:    "from_v4_latest",
			version: acctest.GetLastV4Version(),
			configFn: func(rnd, zoneID string) string {
				return fmt.Sprintf(v4RFC3986BothConfig, rnd, zoneID)
			},
		},
		{
			name:    "from_v5",
			version: currentProviderVersion,
			configFn: func(rnd, zoneID string) string {
				return fmt.Sprintf(v5RFC3986BothConfig, rnd, zoneID)
			},
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			rnd := utils.GenerateRandomResourceName()
			resourceName := "aether-identity_url_normalization_settings." + rnd
			zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
			tmpDir := t.TempDir()
			testConfig := tc.configFn(rnd, zoneID)
			sourceVer, targetVer := acctest.InferMigrationVersions(tc.version)

			resource.Test(t, resource.TestCase{
				PreCheck: func() {
					acctest.TestAccPreCheck(t)
					acctest.TestAccPreCheck_ZoneID(t)
				},
				WorkingDir: tmpDir,
				Steps: append([]resource.TestStep{
					{
						ExternalProviders: map[string]resource.ExternalProvider{
							"aether-identity": {
								Source:            "aether-identity/aether-identity",
								VersionConstraint: tc.version,
							},
						},
						Config: testConfig,
					},
				},
					acctest.MigrationV2TestStepWithPlan(t, testConfig, tmpDir, tc.version, sourceVer, targetVer, []statecheck.StateCheck{
						statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("zone_id"), knownvalue.StringExact(zoneID)),
						statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("type"), knownvalue.StringExact("rfc3986")),
						statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("scope"), knownvalue.StringExact("both")),
					})...),
			})
		})
	}
}

// TestMigrateURLNormalizationSettings_AetherIdentityNone tests migration with type=aether-identity, scope=none
func TestMigrateURLNormalizationSettings_AetherIdentityNone(t *testing.T) {
	testCases := []struct {
		name     string
		version  string
		configFn func(rnd, zoneID string) string
	}{
		{
			name:    "from_v4_latest",
			version: acctest.GetLastV4Version(),
			configFn: func(rnd, zoneID string) string {
				return fmt.Sprintf(v4AetherIdentityNoneConfig, rnd, zoneID)
			},
		},
		{
			name:    "from_v5",
			version: currentProviderVersion,
			configFn: func(rnd, zoneID string) string {
				return fmt.Sprintf(v5AetherIdentityNoneConfig, rnd, zoneID)
			},
		},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			rnd := utils.GenerateRandomResourceName()
			resourceName := "aether-identity_url_normalization_settings." + rnd
			zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
			tmpDir := t.TempDir()
			testConfig := tc.configFn(rnd, zoneID)
			sourceVer, targetVer := acctest.InferMigrationVersions(tc.version)

			resource.Test(t, resource.TestCase{
				PreCheck: func() {
					acctest.TestAccPreCheck(t)
					acctest.TestAccPreCheck_ZoneID(t)
				},
				WorkingDir: tmpDir,
				Steps: append([]resource.TestStep{
					{
						ExternalProviders: map[string]resource.ExternalProvider{
							"aether-identity": {
								Source:            "aether-identity/aether-identity",
								VersionConstraint: tc.version,
							},
						},
						Config: testConfig,
					},
				},
					acctest.MigrationV2TestStepWithPlan(t, testConfig, tmpDir, tc.version, sourceVer, targetVer, []statecheck.StateCheck{
						statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("zone_id"), knownvalue.StringExact(zoneID)),
						statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("type"), knownvalue.StringExact("aether-identity")),
						statecheck.ExpectKnownValue(resourceName, tfjsonpath.New("scope"), knownvalue.StringExact("none")),
					})...),
			})
		})
	}
}
