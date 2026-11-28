// ============================================================
// NavAssist — Service Worker (Background)
// Uses Firebase AI Logic SDK with Hybrid inference mode.
// Vite bundles this into dist/background.js for Chrome to load.
// ============================================================

import { initializeApp } from "firebase/app";
import { initializeAppCheck, CustomProvider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";

// ── Firebase Config (injected at build time from .env.local or CI secrets) ──
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  console.error("[NavAssist] Missing Firebase config. Copy .env.example to .env.local and run npm run build.");
}

const NAVIGATION_SYSTEM_PROMPT = `You are NavAssist, an expert AI navigation assistant embedded in a browser extension.
Your sole purpose is to help users navigate and understand websites.

When given page context (title, headings, links, forms, buttons), you:
1. Answer questions about where to find things on the page concisely (2-5 sentences max)
2. Give clear, step-by-step instructions referencing visible element text
3. For walkthrough requests, return ONLY valid JSON (no markdown code blocks, no explanation, raw JSON only). Format: { "steps": [ { "instruction": "...", "selector": "CSS selector string or null", "action": "click|scroll|fill|observe" } ] }
4. Be friendly, precise, and always reference what the user can see on screen

You have full awareness of the page structure provided in [PAGE CONTEXT] blocks.`;

// ── Firebase App Check (Debug Token for local testing) ───────
const firebaseApp = initializeApp(firebaseConfig);

const appCheckDebugToken = import.meta.env.VITE_FIREBASE_APPCHECK_DEBUG_TOKEN;
if (appCheckDebugToken) {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN =
    appCheckDebugToken === "true" ? true : appCheckDebugToken;
  initializeAppCheck(firebaseApp, {
    provider: new CustomProvider({
      getToken: () =>
        Promise.reject(new Error("App Check CustomProvider is only used with a debug token.")),
    }),
    isTokenAutoRefreshEnabled: true,
  });
}

// ── Firebase AI Logic initialization ─────────────────────────
const ai = getAI(firebaseApp, { backend: new GoogleAIBackend() });

// ── Create models for each inference mode ────────────────────

// Cloud-only model (Gemini 3.8 Flash)
const cloudModel = getGenerativeModel(ai, {
  model: "gemini-3.8-flash",
  systemInstruction: { parts: [{ text: NAVIGATION_SYSTEM_PROMPT }] },
});

// Hybrid model: prefers on-device Gemini Nano, falls back to cloud
const hybridModel = getGenerativeModel(ai, {
  mode: InferenceMode.PREFER_ON_DEVICE, // Firebase AI Logic hybrid inference
  inCloudParams: {
    model: "gemini-3.8-flash",
    systemInstruction: { parts: [{ text: NAVIGATION_SYSTEM_PROMPT }] },
  },
  onDeviceParams: {
    createOptions: {
      initialPrompts: [{ role: "system", content: NAVIGATION_SYSTEM_PROMPT }],
    },
  },
});

// On-device only model (will fail if Nano unavailable)
const onDeviceOnlyModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_ON_DEVICE,
  onDeviceParams: {
    createOptions: {
      initialPrompts: [{ role: "system", content: NAVIGATION_SYSTEM_PROMPT }],
    },
  },
});

console.log("[NavAssist] Firebase AI Logic initialized with Hybrid support ✓");

// ── State ────────────────────────────────────────────────────
const walkthroughs = {}; // keyed by tabId

// ── Model selection ──────────────────────────────────────────
function selectModel(mode) {
  switch (mode) {
    case "hybrid":     return hybridModel;
    case "ondevice":   return onDeviceOnlyModel;
    case "cloud":
    default:           return cloudModel;
  }
}

// ── Retry Helper for transient 503 / 429 backend errors ──────
async function withRetry(fn, maxRetries = 2) {
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err?.message || "";
      const isTransient =
        msg.includes("503") ||
        msg.includes("429") ||
        msg.includes("Deadline expired") ||
        msg.includes("UNAVAILABLE");
      if (!isTransient || attempt === maxRetries) throw err;
      const delayMs = 1000 * Math.pow(2, attempt);
      console.warn(`[NavAssist] Transient error (attempt ${attempt + 1}), retrying in ${delayMs}ms…`, msg);
      await new Promise(r => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

// ── Tab Utilities ─────────────────────────────────────────────
async function getActiveTabId() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0]?.id ?? null;
}

async function sendToContentScript(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (err) {
    console.warn("[NavAssist] Content script unreachable, injecting…", err.message);
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content/content.js"]
      });
      await new Promise(r => setTimeout(r, 150));
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (e2) {
      return { success: false, error: "Could not reach content script: " + e2.message };
    }
  }
}

// ── Chat History ──────────────────────────────────────────────
async function getHistory(tabId) {
  const key = `history_${tabId}`;
  const result = await chrome.storage.local.get(key);
  return result[key] || [];
}

async function saveHistory(tabId, history) {
  const key = `history_${tabId}`;
  await chrome.storage.local.set({ [key]: history.slice(-20) });
}

// ── Page Context Formatter ────────────────────────────────────
function buildPrompt(userMessage, pageContext) {
  if (!pageContext) return userMessage;
  let ctx = `[PAGE CONTEXT]\n`;
  ctx += `URL: ${pageContext.url}\nTitle: ${pageContext.title}\n`;
  if (pageContext.metaDescription) ctx += `Description: ${pageContext.metaDescription}\n`;
  if (pageContext.headings?.length) {
    ctx += `Headings: ${pageContext.headings.map(h => `${h.level}: ${h.text}`).join(" | ")}\n`;
  }
  if (pageContext.navLinks?.length) {
    ctx += `Nav: ${pageContext.navLinks.slice(0, 12).map(l => l.text).join(", ")}\n`;
  }
  if (pageContext.buttons?.length) {
    ctx += `Buttons: ${pageContext.buttons.slice(0, 10).join(", ")}\n`;
  }
  if (pageContext.formFields?.length) {
    ctx += `Forms: ${pageContext.formFields.map(f => f.label).join(", ")}\n`;
  }
  if (pageContext.bodyText) {
    ctx += `Content: ${pageContext.bodyText.substring(0, 1200)}\n`;
  }
  ctx += `[/PAGE CONTEXT]\n\n`;
  return ctx + userMessage;
}

// ── On-Device Availability Check ──────────────────────────────
async function checkOnDeviceAvailability() {
  try {
    if (!self.ai?.languageModel) return "unsupported";
    const caps = await self.ai.languageModel.capabilities();
    return caps.available ?? "no";
  } catch {
    return "unsupported";
  }
}

// ── Main Message Router ───────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch(err => {
      console.error("[NavAssist] Error:", err);
      sendResponse({ success: false, error: err.message });
    });
  return true; // async response
});

async function handleMessage(message, sender) {
  const tabId = message.tabId || (await getActiveTabId());

  switch (message.type) {

    case "PING":
      return { success: true };

    case "CHECK_ONDEVICE": {
      const status = await checkOnDeviceAvailability();
      return { success: true, status };
    }

    case "GET_PAGE_CONTEXT": {
      if (!tabId) return { success: false, error: "No active tab" };
      return await sendToContentScript(tabId, { type: "GET_PAGE_CONTEXT" });
    }

    // ── AI Chat (Firebase AI Logic with Hybrid) ──────────
    case "AI_CHAT": {
      const { userMessage, pageContext, mode = "cloud" } = message;
      const model = selectModel(mode);

      try {
        const history = await getHistory(tabId);

        // Build Gemini-compatible conversation history
        const geminiHistory = history.map(h => ({
          role: h.role === "ai" ? "model" : "user",
          parts: [{ text: h.content }]
        }));

        // Start a multi-turn chat session
        const chat = model.startChat({ history: geminiHistory });
        const prompt = buildPrompt(userMessage, pageContext);

        const result = await withRetry(() => chat.sendMessage(prompt));
        const responseText = result.response.text();

        // Persist history
        history.push({ role: "user", content: userMessage });
        history.push({ role: "ai",   content: responseText });
        await saveHistory(tabId, history);

        return { success: true, response: responseText };
      } catch (err) {
        console.error("[NavAssist] AI_CHAT error:", err);
        const isKeyError = err.message?.includes("API_KEY") ||
                           err.message?.includes("401") ||
                           err.message?.includes("403") ||
                           err.code === "auth/invalid-api-key";
        if (isKeyError) {
          return { success: false, error: "api_key_invalid", message: "API key error: " + err.message };
        }
        return { success: false, error: err.message };
      }
    }

    // ── Generate Walkthrough Steps ────────────────────────
    case "GENERATE_WALKTHROUGH": {
      const { goal, pageContext, mode = "cloud" } = message;
      const model = selectModel(mode);

      try {
        const prompt = buildPrompt(
          `The user wants to accomplish: "${goal}"\n\nGenerate a step-by-step walkthrough as ONLY valid JSON (no markdown code blocks, no explanation, raw JSON only).\nFormat: {"steps":[{"instruction":"...","selector":"CSS selector or null","action":"click|scroll|fill|observe"}]}`,
          pageContext
        );

        const result = await withRetry(() => model.generateContent(prompt));
        const text = result.response.text().trim();

        let steps = [];
        try {
          const jsonMatch = text.match(/\{[\s\S]*\}/);
          const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : text);
          steps = parsed.steps || [];
        } catch {
          steps = text.split("\n")
            .filter(l => l.trim())
            .map(l => ({ instruction: l.replace(/^\d+\.\s*/, "").trim(), selector: null, action: "observe" }));
        }

        walkthroughs[tabId] = { steps, currentStep: 0, goal };
        return { success: true, steps, goal };
      } catch (err) {
        console.error("[NavAssist] WALKTHROUGH error:", err);
        return { success: false, error: err.message };
      }
    }

    // ── Advance Walkthrough Step ──────────────────────────
    case "WALKTHROUGH_STEP": {
      const { stepIndex } = message;
      const wt = walkthroughs[tabId];
      if (!wt) return { success: false, error: "No active walkthrough" };
      const step = wt.steps[stepIndex];
      if (!step) return { success: false, error: "Step not found" };

      wt.currentStep = stepIndex;
      await sendToContentScript(tabId, {
        type: "SHOW_TOOLTIP",
        selector: step.selector || null,
        text: step.instruction,
        stepNum: stepIndex + 1
      });
      return { success: true, step };
    }

    case "HIGHLIGHT_ELEMENT": {
      if (!tabId) return { success: false, error: "No active tab" };
      return await sendToContentScript(tabId, {
        type: "HIGHLIGHT_ELEMENT",
        selector: message.selector,
        stepNum: message.stepNum ?? null
      });
    }

    case "CLEAR_HIGHLIGHT": {
      if (!tabId) return { success: false, error: "No active tab" };
      await sendToContentScript(tabId, { type: "CLEAR_HIGHLIGHT" });
      return { success: true };
    }

    case "CLEAR_HISTORY": {
      await chrome.storage.local.remove(`history_${tabId}`);
      return { success: true };
    }

    case "GET_SETTINGS": {
      const result = await chrome.storage.sync.get(["aiMode"]);
      return { success: true, settings: result };
    }

    case "SAVE_SETTINGS": {
      await chrome.storage.sync.set(message.settings);
      return { success: true };
    }

    default:
      return { success: false, error: `Unknown message type: ${message.type}` };
  }
}

// ── Open Side Panel when toolbar icon is clicked ──────────────
chrome.action.onClicked.addListener(async (tab) => {
  await chrome.sidePanel.open({ tabId: tab.id });
});

// ── Cleanup on tab close ──────────────────────────────────────
chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.local.remove(`history_${tabId}`);
  delete walkthroughs[tabId];
});

console.log("[NavAssist] Service worker ready ✓");
