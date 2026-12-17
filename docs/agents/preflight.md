<!-- ai-skills: managed file. Re-running the installer updates it; put project-specific rules in your own docs. -->
# Preflight: check tooling before using a skill

Do this FIRST, before using any skill, in every pack. Once per task, not per file.
1. Find what the skill depends on: its framework, CLI and MCP server (for example the Angular CLI MCP for Angular, Context7 for library docs, the Shopify CLI, the ST toolchain).
2. Check it is current: the version in the project (`package.json`, lockfile, toolchain `--version`), the `@latest` tag of the MCP server, and the skill's pinned commit in the pack's `vendor.json` against upstream.
3. Look for other MCP servers or tools that exist for the same technology (search the MCP registry or the vendor docs). Suggest one to the user; do not install it without asking.
4. If the skill or MCP is out of date, do not use it silently. Write one line `needs update: <name>, <what is old>, <what is current>` in your reply (and in the task notes if there are any), then continue only with what is still valid, saying so.
5. Do not claim a tool is current or connected unless you checked it in this session.
