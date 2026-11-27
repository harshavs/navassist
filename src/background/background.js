// ============================================================
// NavAssist — Service Worker (Background)
// Uses Gemini REST API directly — no external SDK imports needed.
// This avoids Chrome MV3's restriction on external URL imports.
// ============================================================

// ── CONFIG — Replace with your values from Firebase Console ──
// Firebase Console → Project Settings → Your apps → Web app
const GEMINI_API_KEY = "AIzaSyCNBLDKqIeOflL_TkQfn81Yw-5OrejBnIA"; // Your Firebase Web API key
const GEMINI_MODEL   = "gemini-2.0-flash";
const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

const NAVIGATION_SYSTEM_PROMPT = `You are NavAssist, an expert AI navigation assistant embedded in a browser extension.
Your sole purpose is to help users navigate and understand websites.

When given page context (title, headings, links, forms, buttons), you:
1. Answer questions about where to find things on the page concisely (2-5 sentences max)
2. Give clear, step-by-step instructions referencing visible element text
3. For walkthrough requests, return ONLY valid JSON (no markdown): { "steps": [ { "instruction": "...", "selector": "CSS selector string or null", "action": "click|scroll|fill|observe" } ] }
4. Be friendly, precise, and always reference what the user can see on screen

You have full awareness of the page structure provided in [PAGE CONTEXT] blocks.`;

// ── Walkthrough state (keyed by tabId) ───────────────────────
const walkthroughs = {};

// ── Gemini REST API Call ──────────────────────────────────────
/**
 * Call the Gemini REST API with a conversation history.
 * @param {Array} history - Array of {role, parts:[{text}]} objects
 * @param {string} userMessage - The latest user message
 * @returns {string} - The AI response text
 */
async function callGemini(history, userMessage) {
  const contents = [
    // Include conversation history
    ...history,
    // Add the new user message
    { role: "user", parts: [{ text: userMessage }] }
  ];

  const body = {
    system_instruction: {
      parts: [{ text: NAVIGATION_SYSTEM_PROMPT }]
    },
    contents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 1024,
    }
  };

  const response = await fetch(GEMINI_API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    const msg = err?.error?.message || `HTTP ${response.status}`;
    throw new Error(msg);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Empty response from Gemini");
  return text;
}

/**
 * Call Gemini for on-device mode — falls back to same REST API
 * but we try Chrome's built-in AI first if available.
 */
async function callOnDevice(history, userMessage) {
  try {
    if (self.ai?.languageModel) {
      const caps = await self.ai.languageModel.capabilities();
      if (caps.available === "readily" || caps.available === "after-download") {
        const session = await self.ai.languageModel.create({
          systemPrompt: NAVIGATION_SYSTEM_PROMPT
        });
        // Build a simple text prompt from history
        const histText = history
          .map(h => `${h.role === "user" ? "User" : "Assistant"}: ${h.parts[0].text}`)
          .join("\n");
        const fullPrompt = histText ? `${histText}\nUser: ${userMessage}` : userMessage;
        const result = await session.prompt(fullPrompt);
        session.destroy();
        return result;
      }
    }
  } catch (e) {
    console.warn("[NavAssist] On-device failed, falling back to cloud:", e.message);
  }
  // Fall back to cloud
  return callGemini(history, userMessage);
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
        files: ["src/content/content.js"]
      });
      await new Promise(r => setTimeout(r, 100)); // brief wait for injection
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (e2) {
      return { success: false, error: "Could not reach content script: " + e2.message };
    }
  }
}

// ── Chat History (chrome.storage) ─────────────────────────────
async function getHistory(tabId) {
  const key = `history_${tabId}`;
  const result = await chrome.storage.local.get(key);
  return result[key] || [];
}

async function saveHistory(tabId, history) {
  const key = `history_${tabId}`;
  await chrome.storage.local.set({ [key]: history.slice(-20) }); // keep last 20 turns
}

// ── Page Context Formatter ────────────────────────────────────
function buildPrompt(userMessage, pageContext) {
  if (!pageContext) return userMessage;
  let ctx = `[PAGE CONTEXT]\n`;
  ctx += `URL: ${pageContext.url}\n`;
  ctx += `Title: ${pageContext.title}\n`;
  if (pageContext.metaDescription) ctx += `Description: ${pageContext.metaDescription}\n`;
  if (pageContext.headings?.length) {
    ctx += `Headings: ${pageContext.headings.map(h => `${h.level}: ${h.text}`).join(" | ")}\n`;
  }
  if (pageContext.navLinks?.length) {
    ctx += `Nav: ${pageContext.navLinks.slice(0, 10).map(l => l.text).join(", ")}\n`;
  }
  if (pageContext.buttons?.length) {
    ctx += `Buttons: ${pageContext.buttons.slice(0, 10).join(", ")}\n`;
  }
  if (pageContext.formFields?.length) {
    ctx += `Forms: ${pageContext.formFields.map(f => f.label).join(", ")}\n`;
  }
  if (pageContext.bodyText) {
    ctx += `Content: ${pageContext.bodyText.substring(0, 1000)}\n`;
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
  return true; // keep channel open for async response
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

    case "AI_CHAT": {
      const { userMessage, pageContext, mode = "cloud" } = message;
      const history = await getHistory(tabId);

      // Convert stored history to Gemini format
      const geminiHistory = history.map(h => ({
        role: h.role === "ai" ? "model" : "user",
        parts: [{ text: h.content }]
      }));

      const prompt = buildPrompt(userMessage, pageContext);

      let responseText;
      try {
        if (mode === "ondevice") {
          responseText = await callOnDevice(geminiHistory, prompt);
        } else {
          responseText = await callGemini(geminiHistory, prompt);
        }
      } catch (err) {
        const isKeyError = err.message.includes("API_KEY") || err.message.includes("401") || err.message.includes("403");
        if (isKeyError) {
          return { success: false, error: "api_key_invalid", message: "API key error: " + err.message };
        }
        return { success: false, error: err.message };
      }

      // Persist history
      history.push({ role: "user",  content: userMessage });
      history.push({ role: "ai",    content: responseText });
      await saveHistory(tabId, history);

      return { success: true, response: responseText };
    }

    case "GENERATE_WALKTHROUGH": {
      const { goal, pageContext, mode = "cloud" } = message;
      const prompt = buildPrompt(
        `The user wants to accomplish: "${goal}"\n\nGenerate a step-by-step walkthrough as ONLY valid JSON (no markdown code blocks, no explanation, raw JSON only).\nFormat: {"steps":[{"instruction":"...","selector":"CSS selector or null","action":"click|scroll|fill|observe"}]}`,
        pageContext
      );

      let text;
      try {
        text = mode === "ondevice"
          ? await callOnDevice([], prompt)
          : await callGemini([], prompt);
      } catch (err) {
        return { success: false, error: err.message };
      }

      let steps = [];
      try {
        const jsonMatch = text.trim().match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : text);
        steps = parsed.steps || [];
      } catch {
        // Plain text fallback
        steps = text.split("\n")
          .filter(l => l.trim())
          .map(l => ({ instruction: l.replace(/^\d+\.\s*/, "").trim(), selector: null, action: "observe" }));
      }

      walkthroughs[tabId] = { steps, currentStep: 0, goal };
      return { success: true, steps, goal };
    }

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
      const result = await chrome.storage.sync.get(["aiMode", "showBadge"]);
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

// ── Cleanup when tabs close ───────────────────────────────────
chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.local.remove(`history_${tabId}`);
  delete walkthroughs[tabId];
});

console.log("[NavAssist] Service worker ready ✓");
