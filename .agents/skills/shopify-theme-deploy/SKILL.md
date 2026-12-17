---
name: shopify-theme-deploy
description: Previews, pulls and pushes Shopify themes safely with Shopify CLI - theme dev, list, pull, push with --only and --nodelete, protecting merchant edits in settings_data.json and JSON templates, preview themes and rollback. Use when the user says push, deploy, make it live, publish the theme, pull the theme, start theme dev, preview changes, or roll back.
---

# Shopify theme deploy

The live theme is the shop. A wrong push can wipe the merchant's theme-editor changes or break checkout for real customers.

## 1. Know the target
- `shopify theme list --store <shop>.myshopify.com`: note the **live** theme id and any unpublished preview themes.
- `git status` / `git diff --stat`: know exactly which files changed. That list is what you will push.

## 2. Preview first
- `shopify theme dev --store <shop>` serves local files with real store data on `http://127.0.0.1:9292` and a temporary dev theme. Check the change there (phone width and desktop) before any push.
- Larger changes: push to an unpublished theme (`shopify theme push --unpublished` or `--theme <preview-id>`) and share its preview link.

## 3. Protect merchant data
Files the theme editor writes: `config/settings_data.json`, `templates/*.json`, `sections/*-group.json`.
1. Pull the live copies into a scratch folder: `shopify theme pull --theme <live-id> --only config/settings_data.json --only templates/index.json --path <tmp>`.
2. Diff against local (ignore the auto-generated comment header and line endings).
3. Only your intended keys may differ. If the live file has other changes, merge them into local first.

## 4. Push only what changed
```bash
shopify theme push --store <shop> --theme <live-id> --allow-live --nodelete \
  --only sections/hero-banner.liquid --only assets/sections.css --only templates/index.json
```
- `--only` per file. `--nodelete` stops remote deletions but does not stop overwrites, so the `--only` list is the real safety.
- Uploaded media (images referenced as `shopify://shop_images/<file>`) must exist in Files before the JSON that references them is pushed.
- `--allow-live` only when the user asked to change the live store in this conversation. If your tool blocks live pushes, hand the exact command to the user.

## 5. Verify live
- `curl -s https://<shop>/?r=$RANDOM | grep -c '<unique class or text>'` proves the new code is served.
- Open the changed pages at phone width; check console errors.

## Rollback
- Keep the previous file versions in git. To undo: check out the old files and push the same `--only` list.
- For a risky release, duplicate the live theme in admin first; publishing the duplicate is an instant rollback.

## Common mistakes
- A bare `shopify theme push` from a stale folder: overwrites every file, including the merchant's settings.
- Assuming `--nodelete` protects existing files.
- Deleting a file locally and expecting the push to remove it (with `--nodelete` it stays live; that is usually fine, unused files do nothing).
