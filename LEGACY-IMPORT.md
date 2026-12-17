# Export chat history from the original Vi widget

This process reads only `vi-history-v3` from the original widget's own origin. It does not read `vi-cfg`, browser profiles, API keys or other local storage. Keep the downloaded export private because it contains conversation text.

1. Start the original widget and open `http://127.0.0.1:8766` in the same browser profile that contains its history.
2. Open the browser developer console for that page.
3. Paste and run this snippet. It downloads the history JSON as a local file:

```js
(() => {
  const raw = localStorage.getItem("vi-history-v3");
  if (!raw) throw new Error("No Vi history was found in this browser profile.");
  const records = JSON.parse(raw);
  if (!records || typeof records !== "object" || Array.isArray(records)) {
    throw new Error("The Vi history has an unexpected format.");
  }
  const blob = new Blob([JSON.stringify({ source: "vi-history-v3", records })], {
    type: "application/json"
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "vi-history-export.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
})();
```

4. In Vi Studio, open Settings → Import Vi history export and select the downloaded JSON.

Vi Studio validates each conversation and message, backs up its SQLite database before import and deduplicates by source conversation ID. The import endpoint ignores all fields outside the chat records; never add credentials to the export.
