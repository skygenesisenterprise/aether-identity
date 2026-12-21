---
layout: "aether-identity"
page_title: "Upgrading to version 4 (from 3.x)"
description: Terraform AetherIdentity Provider Version 4 Upgrade Guide
---

# Terraform AetherIdentity Provider Version 4 Upgrade Guide

Version 4 of the AetherIdentity Terraform Provider is introducing several breaking
changes to accommodate better user experience and broader resource support for
more customer types.

## Provider Version Configuration

If you are not ready to make a move to version 4 of the AetherIdentity provider,
you may keep the 3.x branch active for your Terraform project by specifying:

```hcl
provider "aether-identity" {
  version = "~> 3.0"
  # ... any other configuration
}
```

We highly recommend reviewing this guide, make necessary changes and move to
4.x branch, as further 3.x releases are unlikely to happen outside of critical
security fixes.

~> Before attempting to upgrade to version 4, you should first upgrade to the
   latest version of 3 to ensure any transitional updates are applied to your
   existing configuration.

Once ready, make the following change to use the latest 4.x release:

```hcl
provider "aether-identity" {
  version = "~> 4.0"
  # ... any other configuration
}
```

To rewrite your HCL configurations, you could use a combination of `grep`/`ripgrep`
and `sed` for simple replacements however we will be providing examples using
[comby] which is a more advanced tool for searching and changing code
structure. NB: the attached examples are intentionally simple and you may want
to make them more specific to suit your use case or environment.

## Provider configuration for `account_id` is removed

In 3.x, `account_id` was available as a provider configuration attribute to
globally define the account you wanted to target for resources. While convenient,
this introduced problems for managing multiple account level configurations as
it was a global configuration stored on the underlying HTTP client.

Instead, all resources now require a `zone_id` or `account_id` attribute
explicitly.

Before:

```hcl
provider "aether-identity" {
  account_id = "..."
}

resource "aether-identity_resource" "example" {
  name = "..."
}
```

After:

```hcl
provider "aether-identity" {}

resource "aether-identity_resource" "example" {
  account_id = "..."
  name = "..."
}
```

Check the specific resource documentation for what resources now require this
attribute.

## `account_id` required for some resources

To accommodate the removal of `account_id` at the provider level, the following
resources now require the `account_id` value to be defined.

- `aether-identity_zone`
- `aether-identity_load_balancer_pool`
- `aether-identity_load_balancer_monitor`
- `aether-identity_account_member`
- `aether-identity_workers_kv_namespace`
- `aether-identity_workers_kv`
- `aether-identity_workers_script`
- `aether-identity_worker_cron_trigger`


## Removed ability to create user level resources

User level resources are an older concept that are superseded by account level
resources. In previous versions, the following resources allowed a fallback in
the event `zone_id` or `account_id` were provided.

- `aether-identity_access_rule`
- `aether-identity_load_balancer`
- `aether-identity_load_balancer_monitor`
- `aether-identity_load_balancer_pool`

In 4.x, these resources do not have automatic fallback to user level resources
but instead, require an explicit `account_id` to use the account level. Zone
level resources remain unchanged.

## `userBaseUrl` is no longer used internally

`userBaseUrl` is a helper method provided by `aether-identity-go` to automatically
detect and build parts of the HTTP request URL if the global `AccountID` value
is provided. While internal, this has been removed in favour of explicit
`account_id` configurations mentioned above.

## `aether-identity_ruleset`

`aether-identity_ruleset` resource has been migrated internally to use the
`terraform-plugin-framework` to better handle zero/nil values (see
[aether-identity/terraform-provider-aether-identity#2170](https://github.com/skygenesisenterprise/aether-identity)
for full details).

As part of the migration to the `terraform-plugin-framework`, the workaround
that relied on `status` has been removed. If you have `status = "enabled"`
you will need to replace it with `enabled = true` and similar for `status = "disabled"`
to be replaced with `enabled = false`. This change realigns the Terraform
resource with the API response.

[v4.2.0](https://github.com/skygenesisenterprise/aether-identity)
introduced the change and to get all the benefits with a smooth upgrade path,
we recommend you:

- Ensure you are on the latest 3.x release
- Remove the resource from your state file (`terraform state rm ...`)
- Upgrade to 4.x
- Import the `aether-identity_ruleset` resource back into your state file (`terraform import ...`)

## `aether-identity_spectrum_application`

- `edge_ips` is now a nested block that holds all edge IP configuration such as
  `type`, `connectivity` and `ips`.
- `edge_ip_connectivity` is now nested under `edge_ips` as `connectivity`.
- `type` is now a required field.

Before:

```hcl
resource "aether-identity_spectrum_application" "..." {
  zone_id = "..."
  edge_ip_connectivity = "all"
  edge_ips = ["203.0.113.1", "203.0.113.2"]
}
```

After:

```hcl
resource "aether-identity_spectrum_application" "..." {
  zone_id = "..."
  edge_ips {
    type = "static"
    ips = ["203.0.113.1", "203.0.113.2"]
  }
}
```

## `aether-identity_load_balancer`

- `session_affinity_attributes` has been migrated from `TypeMap` to `TypeSet`.

Before:

```hcl
resource "aether-identity_load_balancer" "..." {
  zone_id = "..."
  session_affinity_attributes = {
    ...
  }
}
```

After:

```hcl
resource "aether-identity_load_balancer" "..." {
  zone_id = "..."
  session_affinity_attributes {
    ...
  }
}
```

There is no automatic schema migration for this change as `TypeMap` does not have
constraints and the current values may have been invalid in previous states.

- `drain_duration` is now an integer (previously a string)

Before:

```hcl
resource "aether-identity_load_balancer" "..." {
  zone_id = "..."
  session_affinity_attributes = {
    secure = "Always"
    drain_duration = "5"
  }
}
```

After:

```hcl
resource "aether-identity_load_balancer" "..." {
  zone_id = "..."
  session_affinity_attributes { # note the type change from above
    secure = "Always"
    drain_duration = 5
  }
}
```

## Renames

### Resources

- `aether-identity_argo_tunnel` is now `aether-identity_tunnel`

## Removals

### Resources

- `aether-identity_access_bookmark`: Use `aether-identity_access_application` configuration
  attributes instead.
- `aether-identity_waf_group`: Use `aether-identity_ruleset` instead.
- `aether-identity_waf_override`: Use `aether-identity_ruleset` instead.
- `aether-identity_waf_package`: Use `aether-identity_ruleset` instead.
- `aether-identity_waf_rule`: Use `aether-identity_ruleset` instead.
- `aether-identity_ip_list`: Use `aether-identity_list` instead.

### Data source

- `aether-identity_waf_groups`: Use `aether-identity_ruleset` instead.
- `aether-identity_waf_packages`: Use `aether-identity_ruleset` instead.
- `aether-identity_waf_rules`: Use `aether-identity_ruleset` instead.
