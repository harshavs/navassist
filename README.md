# 🧭 NavAssist — AI Navigation Assistant Chrome Extension

**NavAssist** is a Chrome Extension (Manifest V3) powered by **Firebase AI Logic (Gemini)** that helps users navigate any website. It features an AI chat assistant, guided walkthroughs with element highlighting, and a page structure analyzer.

---

## ✨ Features

| Feature | Description |
|---|---|
| 💬 **AI Chat** | Ask questions about the current page. AI answers using the page's actual content |
| 🗺️ **Guided Walkthroughs** | Describe your goal → AI generates steps → each step highlights the exact element |
| 🔍 **Page Info** | View extracted headings, navigation links, buttons, and form fields |
| ☁️ **Cloud AI** | Gemini 2.0 Flash via Firebase (default, best quality) |
| 📱 **On-Device AI** | Chrome's Gemini Nano (optional, private & offline) |

---

## 🚀 Setup

### 1. Set Up Firebase

1. Go to [console.firebase.google.com](https://console.firebase.google.com)
2. Click **Add project** → give it a name → Create
3. In your project: **Build → AI Logic** → Click **Get started** → Enable Gemini API
4. Go to **Project Settings** (gear icon) → **General** → **Your apps** → **Add app** → Choose **Web (</>)**
5. Register the app → copy the `firebaseConfig` object

### 2. Add Your Firebase Config

Open **`src/background/background.js`** and replace the placeholder config:

```javascript
// Find this near the top of background.js and replace with YOUR values:
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",           // ← Replace
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",   // ← Replace
  projectId: "YOUR_PROJECT_ID",     // ← Replace
  storageBucket: "YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",   // ← Replace
  appId: "YOUR_APP_ID"              // ← Replace
};
```

> ⚠️ **Important**: Never commit real API keys to public repositories.

### 3. Load the Extension in Chrome

1. Open Chrome → go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the `navassist/` folder (the one containing `manifest.json`)
5. The NavAssist icon will appear in your Chrome toolbar!

### 4. Use It

1. Navigate to any website
2. Click the **NavAssist icon** in the toolbar → the side panel opens
3. The page is automatically analyzed
4. Start chatting or create a walkthrough!

---

## 📁 Project Structure

```
navassist/
├── manifest.json                # Chrome Extension manifest (MV3)
├── icons/                       # Extension icons
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
└── src/
    ├── background/
    │   └── background.js        # Service worker + Firebase AI Logic
    ├── content/
    │   └── content.js           # DOM scraper + element highlighter
    ├── firebase/
    │   └── firebase.js          # Firebase config reference (see background.js)
    ├── sidepanel/
    │   ├── sidepanel.html       # Side panel UI
    │   ├── sidepanel.css        # Dark glassmorphism theme
    │   └── sidepanel.js         # Panel interaction logic
    └── utils/
        └── pageAnalyzer.js      # Page context extraction helpers
```

---

## 🔧 AI Mode Options

### ☁️ Cloud AI (Default)
- Uses **Gemini 2.0 Flash** via Firebase AI Logic
- Requires internet connection and Firebase setup
- Best quality, large context window (handles complex pages)
- Requires a Firebase project with AI Logic enabled

### 📱 On-Device AI (Optional)
- Uses Chrome's built-in **Gemini Nano**
- Private — data never leaves your device
- Works offline
- Requirements:
  - Chrome 127 or later
  - Hardware with enough capability
  - Initial model download (~1.7GB on first use)
  - Smaller context window (~4000 tokens)
- Toggle in **Settings** tab (automatically disabled if not available)

---

## 🛠 Troubleshooting

| Issue | Solution |
|---|---|
| "Firebase not configured" | Add your Firebase config to `background.js` |
| Extension not loading | Check `chrome://extensions` for errors; ensure the folder contains `manifest.json` |
| AI not responding | Check DevTools → Extensions → Inspect service worker |
| Element not highlighting | Some pages with strict CSP may block content script injection |
| On-Device unavailable | Requires Chrome 127+ and compatible hardware |

---

## 🔐 Security Notes

- Firebase API keys for web apps are **designed to be public** but should be protected using [Firebase Security Rules](https://firebase.google.com/docs/rules) and optionally [App Check](https://firebase.google.com/docs/app-check)
- The extension only reads page content — it never modifies forms or submits data
- Chat history is stored locally in `chrome.storage.local` and cleared when tabs close

---

## 📄 License

MIT
