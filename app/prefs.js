pref("extensions.zenotes.v1.intensity", 100);
pref("extensions.zenotes.v1.main-comment-label", "Main comment");
pref("extensions.zenotes.v1.untagged-column-label", "Untagged");
pref("extensions.zenotes.v1.default-columns", "[\"source\", \"journal\", \"title\"]");
pref("extensions.zenotes.v1.allow-duplicate-rows", "false");
pref("extensions.zenotes.v1.notes-bg-color", "#ffffff");

// Browser bridge (src/Core/Bridge). Off, closed to every origin, read-only.
pref("extensions.zenotes.v1.bridge-enabled", false);
pref("extensions.zenotes.v1.bridge-port", "23120");
pref("extensions.zenotes.v1.bridge-origins", "");
pref("extensions.zenotes.v1.bridge-allow-writes", false);
pref("extensions.zenotes.v1.bridge-require-token", false);

// AI programs over MCP (src/Core/Mcp). Off, with no collection allowed, and a review before saving.
pref("extensions.zenotes.v1.mcp-enabled", false);
pref("extensions.zenotes.v1.mcp-port", "23121");
pref("extensions.zenotes.v1.mcp-collections", "");
pref("extensions.zenotes.v1.mcp-auto-accept", false);
pref("extensions.zenotes.v1.mcp-can-add", false);
pref("extensions.zenotes.v1.mcp-can-edit", false);
