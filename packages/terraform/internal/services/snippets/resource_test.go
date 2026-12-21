package snippets_test

import (
	"context"
	"fmt"
	"os"
	"regexp"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7"
	"github.com/skygenesisenterprise/aether-identity/aether-identity-go/v7/snippets"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/acctest"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
	"github.com/hashicorp/terraform-plugin-log/tflog"
	"github.com/hashicorp/terraform-plugin-testing/helper/resource"
)

func TestMain(m *testing.M) {
	resource.TestMain(m)
}

func init() {
	resource.AddTestSweepers("aether-identity_snippets", &resource.Sweeper{
		Name: "aether-identity_snippets",
		F:    testSweepAetherIdentitySnippets,
	})
}

func testSweepAetherIdentitySnippets(r string) error {
	ctx := context.Background()
	client := acctest.SharedClient()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	if zoneID == "" {
		tflog.Info(ctx, "Skipping snippets sweep: AETHERIDENTITY_ZONE_ID not set")
		return nil
	}

	list, err := client.Snippets.List(ctx, snippets.SnippetListParams{
		ZoneID: aether-identity.F(zoneID),
	})
	if err != nil {
		tflog.Error(ctx, fmt.Sprintf("Failed to list snippets: %s", err))
		return fmt.Errorf("failed to list snippets: %w", err)
	}

	snippetCount := 0
	for list != nil {
		for _, snippet := range list.Result {
			if !utils.ShouldSweepResource(snippet.SnippetName) {
				continue
			}
			snippetCount++
			tflog.Info(ctx, fmt.Sprintf("Deleting snippet: %s (zone: %s)", snippet.SnippetName, zoneID))
			_, err := client.Snippets.Delete(ctx, snippet.SnippetName, snippets.SnippetDeleteParams{
				ZoneID: aether-identity.F(zoneID),
			})
			if err != nil {
				tflog.Error(ctx, fmt.Sprintf("Failed to delete snippet %s: %s", snippet.SnippetName, err))
				continue
			}
			tflog.Info(ctx, fmt.Sprintf("Deleted snippet: %s", snippet.SnippetName))
		}

		list, err = list.GetNextPage()
		if err != nil {
			tflog.Error(ctx, fmt.Sprintf("Failed to get next page of snippets: %s", err))
			break
		}
	}

	if snippetCount == 0 {
		tflog.Info(ctx, "No snippets to sweep")
	}

	return nil
}

func TestAccAetherIdentitySnippets_Basic(t *testing.T) {
	rnd := utils.GenerateRandomResourceName()
	zoneID := os.Getenv("AETHERIDENTITY_ZONE_ID")

	resource.Test(t, resource.TestCase{
		PreCheck:                 func() { acctest.TestAccPreCheck(t) },
		ProtoV6ProviderFactories: acctest.TestAccProtoV6ProviderFactories,
		Steps: []resource.TestStep{
			{
				Config:      testAccAetherIdentitySnippetsConfig(rnd, zoneID),
				ExpectError: regexp.MustCompile("use 'aether-identity_snippet' instead of 'aether-identity_snippets'"),
			},
		},
	})
}

func testAccAetherIdentitySnippetsConfig(rnd, zoneID string) string {
	return acctest.LoadTestCase("basic.tf", rnd, zoneID)
}
