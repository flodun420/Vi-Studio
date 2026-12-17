export default [
  {
    files: ["web/**/*.js", "scripts/**/*.mjs", "tests-frontend/**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        window: "readonly", document: "readonly", navigator: "readonly",
        fetch: "readonly", console: "readonly", URL: "readonly", Blob: "readonly",
        FormData: "readonly", MediaRecorder: "readonly", AudioContext: "readonly",
        requestAnimationFrame: "readonly", cancelAnimationFrame: "readonly",
        performance: "readonly", setTimeout: "readonly", clearTimeout: "readonly",
        setInterval: "readonly", clearInterval: "readonly", HTMLElement: "readonly",
        HTMLDialogElement: "readonly", Event: "readonly", Error: "readonly", JSON: "readonly",
        Math: "readonly", String: "readonly", Number: "readonly", Array: "readonly",
        Object: "readonly", Promise: "readonly", RegExp: "readonly", Map: "readonly",
        Set: "readonly", Uint8Array: "readonly", ResizeObserver: "readonly",
        crypto: "readonly", alert: "readonly", confirm: "readonly", localStorage: "readonly",
        sessionStorage: "readonly", HTMLTextAreaElement: "readonly", URLSearchParams: "readonly",
        encodeURIComponent: "readonly", atob: "readonly", TextDecoder: "readonly",
        Option: "readonly", Audio: "readonly", process: "readonly"
      }
    },
    rules: { "no-undef": "error", "no-unreachable": "error", "no-duplicate-imports": "error" }
  }
];
