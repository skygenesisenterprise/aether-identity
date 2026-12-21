package rate_limit_test

import (
	"context"
	"errors"
	"fmt"
	"os"
	"regexp"
	"testing"

	aether-identity "github.com/skygenesisenterprise/aether-identity/aether-identity-go"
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
	resource.AddTestSweepers("aether-identity_rate_limit", &resource.Sweeper{
		Name: "aether-identity_rate_limit",
		F:    testSweepAetherIdentityRateLimits,
	})
}

func testSweepAetherIdentityRateLimits(r string) error {
	ctx := context.Background()
	client, clientErr := acctest.SharedV1Client()
	if clientErr != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to create AetherIdentity client: %s", clientErr))
		return clientErr
	}

	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	if zoneID == "" {
		tflog.Info(ctx, "Skipping rate limits sweep: AETHERIDENTITY_ZONE_ID not set")
		return nil
	}

	rateLimits, _, err := client.ListRateLimits(ctx, zoneID, aether-identity.PaginationOptions{})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to fetch rate limits: %s", err))
		return fmt.Errorf("failed to fetch rate limits: %w", err)
	}

	if len(rateLimits) == 0 {
		tflog.Info(ctx, "No rate limits to sweep")
		return nil
	}

	for _, rateLimit := range rateLimits {
		// Use standard filtering helper - rate limits have descriptions
		if rateLimit.Description != "" && !utils.ShouldSweepResource(rateLimit.Description) {
			continue
		}

		tflog.Info(ctx, fmt.Sprintf("Deleting rate limit: %s (zone: %s)", rateLimit.ID, zoneID))
		err := client.DeleteRateLimit(ctx, zoneID, rateLimit.ID)
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to delete rate limit %s: %s", rateLimit.ID, err))
			continue
		}
		tflog.Info(ctx, fmt.Sprintf("Deleted rate limit: %s", rateLimit.ID))
	}

	return nil
}

func TestAccAetherIdentityRateLimit_Basic(t *testing.T) {
	// multiple instances of this config would conflict but we only use it once
	t.Parallel()
	var rateLimit aether-identity.RateLimit
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_rate_limit." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityRateLimitDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityRateLimitConfigBasic(zoneID, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityRateLimitExists(name, &rateLimit),
					testAccCheckAetherIdentityRateLimitIDIsValid(name, zoneID),
					// dont check that specified values are set, this will be evident by lack of plan diff
					// some values will get empty values
					resource.TestCheckResourceAttr(name, "action.0.response.#", "0"),
					resource.TestCheckResourceAttr(name, "bypass_url_patterns.#", "0"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.statuses.#", "0"),
					resource.TestCheckResourceAttr(name, "disabled", "false"),
					// also expect api to generate some values
					resource.TestCheckResourceAttr(name, "match.#", "1"),
					resource.TestCheckResourceAttr(name, "match.0.request.#", "1"),
					resource.TestCheckResourceAttr(name, "match.0.request.0.schemes.#", "1"),
					resource.TestCheckResourceAttr(name, "match.0.request.0.url_pattern", "*"),
					resource.TestCheckResourceAttr(name, "match.0.response.#", "1"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.origin_traffic", "true"),
				),
			},
		},
	})
}

func TestAccAetherIdentityRateLimitChallenge_Basic(t *testing.T) {
	t.Parallel()
	var rateLimit aether-identity.RateLimit
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_rate_limit." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityRateLimitDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityRateLimitChallengeConfigBasic(zoneID, rnd),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityRateLimitExists(name, &rateLimit),
					testAccCheckAetherIdentityRateLimitIDIsValid(name, zoneID),
					// check that the action challenge mode has been set
					resource.TestCheckResourceAttr(name, "action.0.mode", "challenge"),
					resource.TestCheckResourceAttr(name, "action.0.response.#", "0"),
					resource.TestCheckResourceAttr(name, "bypass_url_patterns.#", "0"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.statuses.#", "0"),
					resource.TestCheckResourceAttr(name, "disabled", "false"),
					resource.TestCheckResourceAttr(name, "match.#", "1"),
					resource.TestCheckResourceAttr(name, "match.0.request.#", "1"),
					resource.TestCheckResourceAttr(name, "match.0.request.0.schemes.#", "1"),
					resource.TestCheckResourceAttr(name, "match.0.request.0.url_pattern", "*"),
					resource.TestCheckResourceAttr(name, "match.0.response.#", "1"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.origin_traffic", "true"),
				),
			},
		},
	})
}

func TestAccAetherIdentityRateLimit_FullySpecified(t *testing.T) {
	t.Parallel()
	var rateLimit aether-identity.RateLimit
	zoneName := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_rate_limit." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityRateLimitDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityRateLimitConfigFullySpecified(zoneID, rnd, zoneName),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityRateLimitExists(name, &rateLimit),
					testAccCheckAetherIdentityRateLimitIDIsValid(name, zoneID),
					// checking our overrides of default values worked
					resource.TestCheckResourceAttr(name, "action.0.response.#", "1"),
					resource.TestCheckResourceAttr(name, "action.0.response.0.content_type", "text/plain"),
					resource.TestCheckResourceAttr(name, "action.0.response.0.body", "my response body"),
					resource.TestCheckResourceAttr(name, "bypass_url_patterns.#", "2"),
					resource.TestCheckResourceAttr(name, "match.0.request.0.methods.#", "6"),
					resource.TestCheckResourceAttr(name, "match.0.request.0.schemes.#", "2"),
					resource.TestMatchResourceAttr(name, "match.0.request.0.url_pattern", regexp.MustCompile("tfacc-full")),
					resource.TestCheckResourceAttr(name, "match.0.response.0.origin_traffic", "false"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.statuses.#", "5"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.headers.#", "2"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.headers.0.name", "Test"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.headers.0.op", "ne"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.headers.0.value", "test"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.headers.1.name", "Host"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.headers.1.op", "eq"),
					resource.TestCheckResourceAttr(name, "match.0.response.0.headers.1.value", "localhost"),
					resource.TestCheckResourceAttr(name, "correlate.0.by", "nat"),
					resource.TestCheckResourceAttr(name, "disabled", "true"),
					resource.TestCheckResourceAttr(name, "description", "my fully specified rate limit for a zone"),
				),
			},
		},
	})
}

func TestAccAetherIdentityRateLimit_Update(t *testing.T) {
	t.Parallel()
	var rateLimit aether-identity.RateLimit
	var initialRateLimitId string
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_rate_limit." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityRateLimitDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityRateLimitConfigMatchingUrl(zoneID, rnd, domain),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityRateLimitExists(name, &rateLimit),
					testAccCheckAetherIdentityRateLimitIDIsValid(name, zoneID),
				),
			},
			{
				PreConfig: func() {
					initialRateLimitId = rateLimit.ID
				},
				Config: testAccCheckAetherIdentityRateLimitConfigFullySpecified(zoneID, rnd, domain),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityRateLimitExists(name, &rateLimit),
					testAccCheckAetherIdentityRateLimitIDIsValid(name, zoneID),
					func(state *terraform.State) error {
						if initialRateLimitId != rateLimit.ID {
							// rate limit change shows resource was recreated, we want in place update
							return fmt.Errorf("rate limit id is different after second config applied ( %s -> %s )", initialRateLimitId, rateLimit.ID)
						}
						return nil
					},
				),
			},
		},
	})
}

func TestAccAetherIdentityRateLimit_CreateAfterManualDestroy(t *testing.T) {
	t.Parallel()
	var rateLimit aether-identity.RateLimit
	var initialRateLimitId string
	domain := os.Getenv("AETHERIDENTITY_DOMAIN")
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()
	name := "aether-identity_rate_limit." + rnd

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityRateLimitDestroy,
		Steps: []resource.TestStep{
			{
				Config: testAccCheckAetherIdentityRateLimitConfigMatchingUrl(zoneID, rnd, domain),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityRateLimitExists(name, &rateLimit),
					testAccCheckAetherIdentityRateLimitIDIsValid(name, zoneID),
					testAccManuallyDeleteRateLimit(name, &rateLimit, &initialRateLimitId),
				),
				ExpectNonEmptyPlan: true,
			},
			{
				Config: testAccCheckAetherIdentityRateLimitConfigMatchingUrl(zoneID, rnd, domain),
				Check: resource.ComposeTestCheckFunc(
					testAccCheckAetherIdentityRateLimitExists(name, &rateLimit),
					testAccCheckAetherIdentityRateLimitIDIsValid(name, zoneID),
					func(state *terraform.State) error {
						if initialRateLimitId == rateLimit.ID {
							return fmt.Errorf("rate limit id is unchanged even after we thought we deleted it ( %s )", rateLimit.ID)
						}
						return nil
					},
				),
			},
		},
	})
}

func TestAccAetherIdentityRateLimit_WithoutTimeout(t *testing.T) {
	t.Parallel()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityRateLimitDestroy,
		Steps: []resource.TestStep{
			{
				Config:      testAccCheckAetherIdentityRateLimitConfigWithoutTimeout(zoneID, rnd),
				ExpectError: regexp.MustCompile(regexp.QuoteMeta("rate limit timeout must be set if the 'mode' is simulate or ban")),
			},
		},
	})
}

func TestAccAetherIdentityRateLimit_ChallengeWithTimeout(t *testing.T) {
	t.Parallel()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")
	rnd := utils.GenerateRandomResourceName()

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		CheckDestroy:             testAccCheckAetherIdentityRateLimitDestroy,
		Steps: []resource.TestStep{
			{
				Config:      testAccCheckAetherIdentityRateLimitChallengeConfigWithTimeout(zoneID, rnd),
				ExpectError: regexp.MustCompile(regexp.QuoteMeta("rate limit timeout must not be set if the 'mode' is challenge or js_challenge")),
			},
		},
	})
}

func testAccCheckAetherIdentityRateLimitDestroy(s *terraform.State) error {
	client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
	if clientErr != nil {
		tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
	}

	for _, rs := range s.RootModule().Resources {
		if rs.Type != "aether-identity_rate_limit" {
			continue
		}

		_, err := client.RateLimit(context.Background(), rs.Primary.Attributes[consts.ZoneIDSchemaKey], rs.Primary.ID)
		if err == nil {
			return fmt.Errorf("Rate limit still exists")
		}
	}

	return nil
}

func testAccCheckAetherIdentityRateLimitExists(n string, rateLimit *aether-identity.RateLimit) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		rs, ok := s.RootModule().Resources[n]
		if !ok {
			return fmt.Errorf("not found: %s", n)
		}

		if rs.Primary.ID == "" {
			return fmt.Errorf("No Rate Limit ID is set")
		}

		client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
		if clientErr != nil {
			tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
		}
		foundRateLimit, err := client.RateLimit(context.Background(), rs.Primary.Attributes[consts.ZoneIDSchemaKey], rs.Primary.ID)
		if err != nil {
			return err
		}

		if foundRateLimit.ID != rs.Primary.ID {
			return fmt.Errorf("Rate limit not found")
		}

		*rateLimit = foundRateLimit

		return nil
	}
}

func testAccCheckAetherIdentityRateLimitIDIsValid(n, expectedZoneID string) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		rs, ok := s.RootModule().Resources[n]
		if !ok {
			return fmt.Errorf("not found: %s", n)
		}

		if rs.Primary.ID == "" {
			return fmt.Errorf("No rate limit ID is set")
		}

		if len(rs.Primary.ID) != 32 {
			return fmt.Errorf("invalid id %q, should be a string with 32 characters", rs.Primary.ID)
		}

		if zoneID, ok := rs.Primary.Attributes[consts.ZoneIDSchemaKey]; !ok || len(zoneID) < 1 {
			return errors.New("zone_id is unset, should always be set with id")
		}

		if zoneID, _ := rs.Primary.Attributes[consts.ZoneIDSchemaKey]; zoneID != expectedZoneID {
			return fmt.Errorf("found zone_id value %q, expected %q", zoneID, expectedZoneID)
		}

		return nil
	}
}

func testAccManuallyDeleteRateLimit(name string, rateLimit *aether-identity.RateLimit, initialRateLimitId *string) resource.TestCheckFunc {
	return func(s *terraform.State) error {
		client, clientErr := acctest.SharedV1Client() // TODO(terraform): replace with SharedV2Clent
		if clientErr != nil {
			tflog.Error(context.TODO(), fmt.Sprintf("failed to create AetherIdentity client: %s", clientErr))
		}
		*initialRateLimitId = rateLimit.ID
		err := client.DeleteRateLimit(context.Background(), s.RootModule().Resources[name].Primary.Attributes[consts.ZoneIDSchemaKey], rateLimit.ID)
		if err != nil {
			return err
		}
		return nil
	}
}

func testAccCheckAetherIdentityRateLimitConfigBasic(zoneID, id string) string {
	return acctest.LoadTestCase("ratelimitconfigbasic.tf", id, zoneID)
}

func testAccCheckAetherIdentityRateLimitConfigMatchingUrl(zoneID, id, zoneName string) string {
	return acctest.LoadTestCase("ratelimitconfigmatchingurl.tf", id, zoneID, zoneName)
}

func testAccCheckAetherIdentityRateLimitConfigFullySpecified(zoneID, id, zoneName string) string {
	return acctest.LoadTestCase("ratelimitconfigfullyspecified.tf", id, zoneID, zoneName)
}

func testAccCheckAetherIdentityRateLimitChallengeConfigBasic(zoneID, id string) string {
	return acctest.LoadTestCase("ratelimitchallengeconfigbasic.tf", id, zoneID)
}

func testAccCheckAetherIdentityRateLimitConfigWithoutTimeout(zoneID, id string) string {
	return acctest.LoadTestCase("ratelimitconfigwithouttimeout.tf", id, zoneID)
}

func testAccCheckAetherIdentityRateLimitChallengeConfigWithTimeout(zoneID, id string) string {
	return acctest.LoadTestCase("ratelimitchallengeconfigwithtimeout.tf", id, zoneID)
}
