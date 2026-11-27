// ============================================================
// NavAssist — Content Script
// Injected into every page. Handles:
//   • DOM extraction & page context collection
//   • Element highlighting with animated glow overlay
//   • Tooltip rendering for walkthrough steps
//   • Scroll-to-element functionality
// ============================================================

(function () {
  "use strict";

  // Prevent double injection
  if (window.__navassist_injected__) return;
  window.__navassist_injected__ = true;

  // ── State ────────────────────────────────────────────────
  let currentHighlight = null;
  let currentTooltip = null;
  let tooltipTimeout = null;

  // ── Inject Styles ────────────────────────────────────────
  const style = document.createElement("style");
  style.id = "navassist-styles";
  style.textContent = `
    .navassist-highlight {
      position: absolute !important;
      pointer-events: none !important;
      border-radius: 6px !important;
      border: 2px solid #6c63ff !important;
      box-shadow: 0 0 0 3px rgba(108,99,255,0.25), 0 0 20px rgba(108,99,255,0.4) !important;
      z-index: 2147483645 !important;
      transition: all 0.3s ease !important;
      animation: navassist-pulse 1.8s ease-in-out infinite !important;
    }

    @keyframes navassist-pulse {
      0%, 100% { box-shadow: 0 0 0 3px rgba(108,99,255,0.25), 0 0 20px rgba(108,99,255,0.4); }
      50%       { box-shadow: 0 0 0 6px rgba(108,99,255,0.1), 0 0 35px rgba(108,99,255,0.6); }
    }

    .navassist-tooltip {
      position: absolute !important;
      z-index: 2147483646 !important;
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%) !important;
      color: #e8e8ff !important;
      border: 1px solid rgba(108,99,255,0.5) !important;
      border-radius: 10px !important;
      padding: 10px 14px !important;
      max-width: 280px !important;
      font-size: 13px !important;
      font-family: 'Inter', system-ui, sans-serif !important;
      line-height: 1.5 !important;
      box-shadow: 0 8px 32px rgba(0,0,0,0.5) !important;
      pointer-events: none !important;
      animation: navassist-tooltip-in 0.25s ease !important;
    }

    @keyframes navassist-tooltip-in {
      from { opacity: 0; transform: translateY(6px); }
      to   { opacity: 1; transform: translateY(0); }
    }

    .navassist-tooltip-step {
      display: inline-block !important;
      background: #6c63ff !important;
      color: white !important;
      border-radius: 50% !important;
      width: 20px !important;
      height: 20px !important;
      text-align: center !important;
      line-height: 20px !important;
      font-size: 11px !important;
      font-weight: 700 !important;
      margin-right: 8px !important;
      flex-shrink: 0 !important;
    }

    .navassist-tooltip-header {
      display: flex !important;
      align-items: flex-start !important;
      gap: 6px !important;
      margin-bottom: 4px !important;
    }

    .navassist-tooltip-dismiss {
      position: absolute !important;
      top: 6px !important;
      right: 8px !important;
      background: none !important;
      border: none !important;
      color: rgba(255,255,255,0.4) !important;
      cursor: pointer !important;
      font-size: 14px !important;
      pointer-events: all !important;
      line-height: 1 !important;
    }

    .navassist-step-badge {
      position: absolute !important;
      top: -10px !important;
      left: -10px !important;
      background: #6c63ff !important;
      color: white !important;
      border-radius: 50% !important;
      width: 24px !important;
      height: 24px !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      font-size: 12px !important;
      font-weight: 700 !important;
      font-family: 'Inter', system-ui, sans-serif !important;
      z-index: 2147483647 !important;
      pointer-events: none !important;
    }
  `;
  document.head.appendChild(style);

  // ── Highlight Logic ───────────────────────────────────────

  function clearHighlight() {
    if (currentHighlight) {
      currentHighlight.remove();
      currentHighlight = null;
    }
    if (currentTooltip) {
      currentTooltip.remove();
      currentTooltip = null;
    }
    if (tooltipTimeout) {
      clearTimeout(tooltipTimeout);
      tooltipTimeout = null;
    }
  }

  function findElement(selector) {
    if (!selector) return null;
    try {
      // Try CSS selector first
      const el = document.querySelector(selector);
      if (el) return el;
    } catch {}

    // Try text content matching as fallback
    if (typeof selector === "string" && !selector.startsWith(".") && !selector.startsWith("#")) {
      const allEls = document.querySelectorAll("a, button, [role='button'], label, h1, h2, h3, li, span, p");
      for (const el of allEls) {
        if (el.innerText?.trim().toLowerCase().includes(selector.toLowerCase())) {
          return el;
        }
      }
    }
    return null;
  }

  function highlightElement(selector, stepNum = null, autoRemove = true) {
    clearHighlight();

    const target = findElement(selector);
    if (!target) return false;

    // Scroll into view smoothly
    target.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });

    // Create overlay div positioned absolutely over the element
    const overlay = document.createElement("div");
    overlay.className = "navassist-highlight";

    // If a step number is given, add badge
    if (stepNum !== null) {
      const badge = document.createElement("div");
      badge.className = "navassist-step-badge";
      badge.textContent = stepNum;
      overlay.appendChild(badge);
    }

    positionOverlay(overlay, target);
    document.body.appendChild(overlay);
    currentHighlight = overlay;

    // Keep overlay in sync with element position on scroll/resize
    const updatePosition = () => positionOverlay(overlay, target);
    window.addEventListener("scroll", updatePosition, { passive: true });
    window.addEventListener("resize", updatePosition, { passive: true });

    if (autoRemove) {
      tooltipTimeout = setTimeout(() => clearHighlight(), 8000);
    }

    return true;
  }

  function positionOverlay(overlay, target) {
    const rect = target.getBoundingClientRect();
    const scrollX = window.pageXOffset || document.documentElement.scrollLeft;
    const scrollY = window.pageYOffset || document.documentElement.scrollTop;
    overlay.style.top = `${rect.top + scrollY - 4}px`;
    overlay.style.left = `${rect.left + scrollX - 4}px`;
    overlay.style.width = `${rect.width + 8}px`;
    overlay.style.height = `${rect.height + 8}px`;
  }

  function showTooltip(selector, text, stepNum = null) {
    // Highlight the element
    const found = highlightElement(selector, stepNum, false);

    // Create tooltip
    const tooltip = document.createElement("div");
    tooltip.className = "navassist-tooltip";

    if (stepNum !== null) {
      const header = document.createElement("div");
      header.className = "navassist-tooltip-header";
      const badge = document.createElement("span");
      badge.className = "navassist-tooltip-step";
      badge.textContent = stepNum;
      header.appendChild(badge);
      tooltip.appendChild(header);
    }

    const msgEl = document.createElement("span");
    msgEl.textContent = text;
    tooltip.appendChild(msgEl);

    const dismiss = document.createElement("button");
    dismiss.className = "navassist-tooltip-dismiss";
    dismiss.textContent = "✕";
    dismiss.onclick = () => clearHighlight();
    tooltip.appendChild(dismiss);

    document.body.appendChild(tooltip);
    currentTooltip = tooltip;

    // Position tooltip near the highlighted element if found
    if (found && currentHighlight) {
      const rect = currentHighlight.getBoundingClientRect();
      const scrollY = window.pageYOffset;
      const tooltipTop = rect.bottom + scrollY + 10;
      const tooltipLeft = Math.max(10, rect.left + window.pageXOffset);
      tooltip.style.top = `${tooltipTop}px`;
      tooltip.style.left = `${Math.min(tooltipLeft, window.innerWidth - 300)}px`;
    } else {
      // Center on screen
      tooltip.style.top = `${window.pageYOffset + window.innerHeight * 0.3}px`;
      tooltip.style.left = `${Math.max(10, (window.innerWidth - 280) / 2)}px`;
    }

    tooltipTimeout = setTimeout(() => clearHighlight(), 12000);
  }

  // ── Page Context Extraction ───────────────────────────────

  function extractPageContext() {
    const context = {
      url: window.location.href,
      title: document.title,
      headings: [],
      navLinks: [],
      buttons: [],
      formFields: [],
      bodyText: "",
      metaDescription: ""
    };

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) context.metaDescription = metaDesc.getAttribute("content") || "";

    document.querySelectorAll("h1, h2, h3").forEach(h => {
      const text = h.innerText?.trim();
      if (text && text.length > 1 && text.length < 200) {
        context.headings.push({ level: h.tagName.toLowerCase(), text });
      }
    });

    const navSet = new Set();
    ["nav a", "header a", "[role='navigation'] a", ".nav a", ".navbar a", ".menu a"].forEach(sel => {
      document.querySelectorAll(sel).forEach(a => {
        const text = a.innerText?.trim();
        const href = a.getAttribute("href");
        if (text && text.length > 0 && text.length < 60 && href && !navSet.has(text)) {
          navSet.add(text);
          context.navLinks.push({ text, href });
        }
      });
    });
    context.navLinks = context.navLinks.slice(0, 30);

    const btnSet = new Set();
    document.querySelectorAll("button, [role='button'], input[type='submit'], input[type='button']").forEach(btn => {
      const text = (btn.innerText || btn.value || btn.getAttribute("aria-label") || "")?.trim();
      if (text && text.length > 0 && text.length < 80 && !btnSet.has(text)) {
        btnSet.add(text);
        context.buttons.push(text);
      }
    });
    context.buttons = context.buttons.slice(0, 20);

    document.querySelectorAll("input:not([type='hidden']), select, textarea").forEach(field => {
      const label = getFieldLabel(field);
      const type = field.tagName === "SELECT" ? "select" : (field.type || field.tagName.toLowerCase());
      if (label || field.placeholder) {
        context.formFields.push({ type, label: label || field.placeholder || field.name || "" });
      }
    });
    context.formFields = context.formFields.slice(0, 15);

    const bodyClone = document.body.cloneNode(true);
    bodyClone.querySelectorAll("script, style, noscript, svg").forEach(el => el.remove());
    context.bodyText = (bodyClone.innerText || "").replace(/\s+/g, " ").trim().substring(0, 2500);

    return context;
  }

  function getFieldLabel(field) {
    if (field.id) {
      const lbl = document.querySelector(`label[for="${field.id}"]`);
      if (lbl) return lbl.innerText?.trim();
    }
    const parentLabel = field.closest("label");
    if (parentLabel) return parentLabel.innerText?.trim();
    return field.getAttribute("aria-label") || "";
  }

  // ── Message Handler ───────────────────────────────────────

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.type) {
      case "GET_PAGE_CONTEXT":
        sendResponse({ success: true, context: extractPageContext() });
        break;

      case "HIGHLIGHT_ELEMENT":
        const found = highlightElement(message.selector, message.stepNum ?? null, true);
        sendResponse({ success: found });
        break;

      case "SHOW_TOOLTIP":
        showTooltip(message.selector, message.text, message.stepNum ?? null);
        sendResponse({ success: true });
        break;

      case "CLEAR_HIGHLIGHT":
        clearHighlight();
        sendResponse({ success: true });
        break;

      case "PING":
        sendResponse({ success: true, ready: true });
        break;

      default:
        sendResponse({ success: false, error: "Unknown message type" });
    }
    return false; // synchronous responses
  });

  console.log("[NavAssist] Content script ready on:", window.location.hostname);
})();
