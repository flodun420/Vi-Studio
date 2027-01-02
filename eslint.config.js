import fs from "node:fs";
import { parse } from "espree";

// The scripts of index.html share one scope. Their top-level names are read from the files, so that a
// name used in one file and declared in another is known, and one declared nowhere is an error.
const PAGE = [...fs.readFileSync(new URL("web/index.html", import.meta.url), "utf8").matchAll(/<script defer src="\/([\w-]+\.js)"/g)].map(m => "web/" + m[1]);
const pageNames = Object.fromEntries(PAGE.flatMap(file =>
  parse(fs.readFileSync(new URL(file, import.meta.url), "utf8"), { ecmaVersion: "latest" }).body.flatMap(node =>
    node.type === "FunctionDeclaration" ? [[node.id.name, "readonly"]]
      : node.type === "VariableDeclaration" ? node.declarations.map(d => [d.id.name, node.kind === "let" ? "writable" : "readonly"])
        : [])));
const shared = names => Object.fromEntries(names.split(" ").map(name => [name, "readonly"]));

export default [
  {
    files: ["web/**/*.js", "scripts/**/*.mjs", "tests-frontend/**/*.js", "tests-unit/**/*.js"],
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
        Option: "readonly", Audio: "readonly", process: "readonly",
        innerHeight: "readonly", innerWidth: "readonly", location: "readonly", Element: "readonly", CustomEvent: "readonly", OfflineAudioContext: "readonly", getComputedStyle: "readonly", MutationObserver: "readonly", matchMedia: "readonly", createImageBitmap: "readonly", FileReader: "readonly", AbortController: "readonly", TextEncoder: "readonly", btoa: "readonly", indexedDB: "readonly", prompt: "readonly", File: "readonly"
      }
    },
    rules: { "no-undef": "error", "no-unreachable": "error", "no-duplicate-imports": "error" }
  },
  { files: ["tests-unit/**/*.js"], languageOptions: { globals: { structuredClone: "readonly" } } },
  // What each file split out of app.js uses from the other page scripts.
  {
    files: ["web/app.js", "web/core.js", "web/loulou.js", "web/settings-cards.js", "web/settings.js", "web/messages.js", "web/projects.js", "web/voice-chat.js", "web/composer.js", "web/chat.js", "web/sign-in.js", "web/watcher.js"],
    languageOptions: { sourceType: "script", globals: { ...pageNames, MutationObserver: "readonly", globalThis: "readonly" } }
  },
  // These stay small enough to be read whole: past the limit, give a part its own file.
  {
    files: ["web/core.js", "web/loulou.js", "web/settings-cards.js", "web/settings.js", "web/messages.js", "web/projects.js", "web/voice-chat.js", "web/composer.js", "web/chat.js", "web/sign-in.js", "web/watcher.js"],
    rules: { "max-lines": ["error", 1100] }
  },
  {
    files: ["web/dashboard.js"],
    languageOptions: {
      globals: { briefingReset: "writable", ...shared([
        "$ $$ api toast state viFx viBackendOnline render louOpen louRead louWrite louNow louShift louSummary readableScene composerParts openGamesSettings openCultureSettings openWeatherSettings",
        "playbackEpoch stopAssistantAudio playAssistantAudio bindVoiceRecorder bindComposerKeys bindAttachments beginTalk endTalk updateModelSelects persistModel",
        "viTypedCommand createChat renderMessages sendMessage placeDrawer confirmAction"
      ].join(" ")) }
    }
  },
  {
    files: ["web/voice-focus.js"],
    languageOptions: { sourceType: "script", globals: shared("$ state talkMode talkState endTalk muteTalk unmuteTalk interruptTalk viFx") }
  },
  {
    files: ["web/dashboard-layout.js", "web/widget-blocks.js", "web/dashboard-widgets.js"],
    languageOptions: { sourceType: "script" }
  },
  {
    files: ["web/rich-text.js"],
    languageOptions: { globals: shared("getSelection NodeFilter InputEvent innerHeight") }
  },
  {
    files: ["web/writer.js"],
    languageOptions: { globals: shared("$ api toast iconSvg line27 composerInput confirmAction iconButtonLabel colorAttributes paintColor openColorDrawer placeDrawer viCombo viRichText viEmphasis") }
  },
  {
    files: ["web/notes-widget.js"],
    languageOptions: {
      globals: {
        ...shared("$ api toast state viFx iconSvg iconButton iconButtonLabel widgetActionIcon viBadge confirmAction copyMessage noticeNode projectAllowsTalk sendTurn"),
        ...shared("serviceUI workspacePanelStack createChat refreshModels shownModels renderMessages loadChats activeProject historyTab"),
        ...shared("talkMode endTalk stopAssistantAudio voiceRequests voiceDecision watchSpeechEnd"),
        ...shared("paintColor viTypedCommand studioShortcut viShortcut reviewStudioCommand dockSpace"),
        noteGuard: "readonly", quickFolder: "writable"
      }
    }
  },
  {
    files: ["web/global-search.js"],
    languageOptions: { globals: { ...shared("iconSvg api state render openChat selectProject toast line27"), noteGuard: "writable" } }
  },
  {
    files: ["web/planner.js"],
    languageOptions: { globals: shared("iconSvg") }
  },
  // The games page is a page of its own, in a frame.
  {
    files: ["web/games.js"],
    languageOptions: { sourceType: "script", globals: shared("addEventListener scrollTo history") }
  },
  // So is Culture Corn. Its files share one scope: culture.js, loaded last, holds the helpers and the data.
  {
    files: ["web/culture.js"],
    languageOptions: { sourceType: "script", globals: shared("addEventListener scrollTo history box hash kindColor shape HEART sheet dirty leave shut turn openWork openFind closeFind bindCard bulkDirty leaveBulk shutBulk bindBulk pagesDirty pageTyped typed progressView nextView timelineView statsView drawView bindViews") }
  },
  {
    files: ["web/culture-card.js"],
    languageOptions: { sourceType: "script", globals: shared("structuredClone $ $$ esc num fold option by KIND works queue today choices keys shown pref keep ask send apply tell morph toast tip") }
  },
  {
    files: ["web/culture-bulk.js"],
    languageOptions: { sourceType: "script", globals: shared("$ esc num plural fold option KIND choices pref ask apply tell tip already blank payload toggles remote say finding closeFind shape") }
  },
  {
    files: ["web/culture-views.js"],
    languageOptions: { sourceType: "script", globals: shared("addEventListener $ $$ esc num plural cmp option calm KIND works queue choices pref shown inKind isOwned finishedYear by view label called card rove send toast sheet box kindColor shape") }
  },
  {
    files: ["web/shell-autohide.js", "web/timer.js"],
    languageOptions: { sourceType: "script" }
  },
  {
    files: ["web/gm-pictures.js"],
    languageOptions: { sourceType: "script", globals: shared("api toast confirmAction addEventListener") }
  },
  {
    files: ["web/game-master.js"],
    languageOptions: { globals: shared("gmPictures api toast viFx iconSvg gmAutoOrder state imageViewer playbackEpoch stopAssistantAudio playAssistantAudio readableScene") }
  }
];
