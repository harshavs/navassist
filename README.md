# 🧭 NavAssist — AI Navigation Assistant Chrome Extension

**NavAssist** is a Chrome Extension (Manifest V3) powered by **Firebase AI Logic (Gemini)** that helps users navigate any website. It features an AI chat assistant, guided walkthroughs with element highlighting, and a page structure analyzer.

---

## ✨ Features

| Feature | Description |
|---|---|
| 💬 **AI Chat** | Ask questions about the current page. AI answers using the page's actual content |
| 🗺️ **Guided Walkthroughs** | Describe your goal → AI generates steps → each step highlights the exact element |
| 🔍 **Page Info** | View extracted headings, navigation links, buttons, and form fields |
| ⚡ **Hybrid AI** | Firebase AI Logic (`PREFER_ON_DEVICE`): uses Gemini Nano locally when available, falls back to cloud Gemini Flash (default) |
| ☁️ **Cloud AI** | Gemini 3.8 Flash via Firebase (always cloud, best quality) |
| 📱 **On-Device AI** | Chrome's Gemini Nano (strictly local, private & offline) |

---

## 🚀 Setup

### 1. Set Up Firebase

1. Go to [console.firebase.google.com](https://console.firebase.google.com)
2. Click **Add project** → give it a name → Create
3. In your project: **Build → AI Logic** → Click **Get started** → Enable Gemini API
4. Go to **Project Settings** (gear icon) → **General** → **Your apps** → **Add app** → Choose **Web (</>)**
5. Register the app → copy the `firebaseConfig` object

### 2. Add Your Firebase Config

Copy `.env.example` to `.env.local` (which is git-ignored) and fill in your Firebase values:

```bash
cp .env.example .env.local
```

```env
VITE_FIREBASE_API_KEY=YOUR_API_KEY
VITE_FIREBASE_AUTH_DOMAIN=YOUR_PROJECT_ID.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=YOUR_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET=YOUR_PROJECT_ID.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=YOUR_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID=YOUR_APP_ID
VITE_FIREBASE_MEASUREMENT_ID=YOUR_MEASUREMENT_ID
```

> ⚠️ **Important**: Never commit `.env.local` or `dist/` (Vite injects your env variables into `dist/` at build time). Both are listed in `.gitignore`. For GitHub Actions builds, add the same 7 keys under **Settings → Secrets and variables → Actions**.

### 3. Install & Build the Extension

```bash
npm install
npm run build
```

This bundles the Firebase AI Logic SDK and extension scripts with Vite and outputs the loadable extension into `dist/`.

### 4. Load the Extension in Chrome

1. Open Chrome → go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select the **`navassist/dist/`** folder (the built output containing `manifest.json`)
5. The NavAssist icon will appear in your Chrome toolbar!

### 5. Use It

1. Navigate to any website
2. Click the **NavAssist icon** in the toolbar → the side panel opens
3. The page is automatically analyzed
4. Start chatting or create a walkthrough!

---

## 📁 Project Structure

```
navassist/
├── manifest.json                # Source Chrome Extension manifest (MV3)
├── package.json                 # Dependencies (firebase, vite) & build scripts
├── vite.config.js               # Vite multi-entry bundler config
├── postbuild.js                 # Copies static assets & generates dist/manifest.json
├── dist/                        # Built extension (load this folder in Chrome)
├── icons/                       # Extension icons
│   ├── icon16.png
│   ├── icon32.png
│   ├── icon48.png
│   └── icon128.png
└── src/
    ├── background/
    │   └── background.js        # Service worker + Firebase AI Logic (Hybrid/Cloud/On-Device)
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

### ⚡ Hybrid AI (Default)
- Uses Firebase AI Logic `InferenceMode.PREFER_ON_DEVICE`
- Automatically runs on Chrome's built-in **Gemini Nano** when available, and falls back to **Gemini 3.8 Flash** in the cloud if unavailable or offline

### ☁️ Cloud Only
- Uses **Gemini 3.8 Flash** via Firebase AI Logic
- Requires internet connection and Firebase setup
- Best quality, large context window (handles complex pages)
- Requires a Firebase project with AI Logic enabled

### 📱 On-Device Only
- Uses Chrome's built-in **Gemini Nano** (`InferenceMode.ONLY_ON_DEVICE`)
- Private — data never leaves your device, no cloud fallback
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
