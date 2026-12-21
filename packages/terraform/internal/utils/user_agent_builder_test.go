package utils_test

import (
	"reflect"
	"testing"

	"github.com/skygenesisenterprise/aether-identity/aether-identity-go"
	"github.com/skygenesisenterprise/aether-identity/terraform-provider-aether-identity/internal/utils"
)

func TestUserAgentBuilding(t *testing.T) {
	tests := []struct {
		input  utils.UserAgentBuilderParams
		expect string
	}{
		{input: utils.UserAgentBuilderParams{ProviderVersion: aether-identity.StringPtr("1.0")}, expect: "terraform-provider-aether-identity/1.0"},
		{input: utils.UserAgentBuilderParams{ProviderVersion: aether-identity.StringPtr("1.0"), PluginType: aether-identity.StringPtr("terraform-plugin-foo")}, expect: "terraform-provider-aether-identity/1.0 terraform-plugin-foo"},
		{input: utils.UserAgentBuilderParams{ProviderVersion: aether-identity.StringPtr("1.0"), PluginType: aether-identity.StringPtr("terraform-plugin-foo"), PluginVersion: aether-identity.StringPtr("1.2.3")}, expect: "terraform-provider-aether-identity/1.0 terraform-plugin-foo/1.2.3"},
		{input: utils.UserAgentBuilderParams{ProviderVersion: aether-identity.StringPtr("1.0"), PluginType: aether-identity.StringPtr("terraform-plugin-foo"), PluginVersion: aether-identity.StringPtr("1.2.3"), TerraformVersion: aether-identity.StringPtr("9.9.9")}, expect: "terraform-provider-aether-identity/1.0 terraform-plugin-foo/1.2.3 terraform/9.9.9"},
		{input: utils.UserAgentBuilderParams{ProviderVersion: aether-identity.StringPtr("1.0"), OperatorSuffix: aether-identity.StringPtr("example/v88")}, expect: "terraform-provider-aether-identity/1.0 example/v88"},
		{input: utils.UserAgentBuilderParams{ProviderVersion: aether-identity.StringPtr("1.0"), OperatorSuffix: aether-identity.StringPtr("example/v88"), TerraformVersion: aether-identity.StringPtr("1.2.3")}, expect: "terraform-provider-aether-identity/1.0 example/v88"},
		{input: utils.UserAgentBuilderParams{ProviderVersion: aether-identity.StringPtr("1.0"), TerraformVersion: aether-identity.StringPtr("1.2.3")}, expect: "terraform-provider-aether-identity/1.0 terraform/1.2.3"},
	}

	for _, tc := range tests {
		got := utils.BuildUserAgent(tc.input)
		if !reflect.DeepEqual(tc.expect, got) {
			t.Fatalf("expected: %v, got: %v", tc.expect, got)
		}
	}
}
