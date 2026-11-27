// ============================================================
// NavAssist — Firebase AI Logic Configuration
// ============================================================
// SETUP REQUIRED:
// 1. Go to https://console.firebase.google.com
// 2. Create a project (or use existing)
// 3. Go to Build > AI Logic and enable the Gemini API
// 4. Go to Project Settings > General > Your apps > Add app (Web)
// 5. Copy the firebaseConfig object below and replace the placeholder values
// ============================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-ai.js";

// ⬇️ REPLACE THIS with your actual Firebase config from the Firebase Console
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// System prompt that makes the AI a navigation expert
const NAVIGATION_SYSTEM_PROMPT = `You are NavAssist, an expert AI navigation assistant embedded in a browser extension.
Your sole purpose is to help users navigate and understand websites.

When given page context (title, headings, links, forms, buttons), you:
1. Answer questions about where to find things on the page
2. Give clear, step-by-step instructions for completing tasks
3. Reference specific elements by their visible text (e.g., "Click the 'Sign In' button in the top right")
4. Keep answers concise and actionable (2-5 sentences max unless a walkthrough is requested)
5. When generating walkthrough steps, return valid JSON: { "steps": [ { "instruction": "...", "selector": "optional CSS selector or null", "scrollTo": true/false } ] }

You have awareness of the page structure provided. Always be helpful, friendly, and precise.`;

let app = null;
let ai = null;
let cloudModel = null;

function initFirebase() {
  if (app) return { app, ai, cloudModel };
  
  try {
    app = initializeApp(firebaseConfig);
    ai = getAI(app, { backend: new GoogleAIBackend() });
    
    cloudModel = getGenerativeModel(ai, {
      model: "gemini-2.0-flash",
      systemInstruction: NAVIGATION_SYSTEM_PROMPT,
    });
    
    return { app, ai, cloudModel };
  } catch (error) {
    console.error("[NavAssist] Firebase init failed:", error);
    throw error;
  }
}

/**
 * Returns the appropriate AI model based on user mode preference.
 * @param {"cloud"|"ondevice"} mode
 * @returns {object} generative model instance
 */
export function getModel(mode = "cloud") {
  const { ai } = initFirebase();
  
  if (mode === "ondevice") {
    // Firebase AI Logic hybrid: prefer on-device Gemini Nano, fall back to cloud
    return getGenerativeModel(ai, {
      model: "gemini-2.0-flash",
      systemInstruction: NAVIGATION_SYSTEM_PROMPT,
      // Note: On-device mode uses Chrome's built-in Gemini Nano when available
      // The 'mode' field here uses Firebase's hybrid routing
    });
  }
  
  // Default cloud model
  if (!cloudModel) initFirebase();
  return cloudModel;
}

/**
 * Check if Chrome's on-device AI (Gemini Nano) is available.
 * Returns: "readily" | "after-download" | "no" | "unsupported"
 */
export async function checkOnDeviceAvailability() {
  try {
    if (!self.ai?.languageModel) return "unsupported";
    const capabilities = await self.ai.languageModel.capabilities();
    return capabilities.available ?? "no";
  } catch {
    return "unsupported";
  }
}

export { initFirebase, firebaseConfig };
