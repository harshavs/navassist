// ============================================================
// NavAssist — Page Analyzer Utility
// Extracts structured context from the current page DOM
// ============================================================

/**
 * Extracts a rich summary of the current page for AI context.
 * Runs inside the content script's execution context.
 */
export function extractPageContext() {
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

  // Meta description
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) context.metaDescription = metaDesc.getAttribute("content") || "";

  // Headings (h1–h3)
  document.querySelectorAll("h1, h2, h3").forEach(h => {
    const text = h.innerText?.trim();
    if (text && text.length > 1 && text.length < 200) {
      context.headings.push({ level: h.tagName.toLowerCase(), text });
    }
  });

  // Navigation links
  const navSelectors = ["nav a", "header a", "[role='navigation'] a", ".nav a", ".navbar a", ".menu a"];
  const navSet = new Set();
  navSelectors.forEach(sel => {
    document.querySelectorAll(sel).forEach(a => {
      const text = a.innerText?.trim();
      const href = a.getAttribute("href");
      if (text && text.length > 0 && text.length < 60 && href && !navSet.has(text)) {
        navSet.add(text);
        context.navLinks.push({ text, href });
      }
    });
  });
  // Limit to 30 nav links
  context.navLinks = context.navLinks.slice(0, 30);

  // Visible buttons
  const buttonSet = new Set();
  document.querySelectorAll("button, [role='button'], input[type='submit'], input[type='button'], a.btn, a.button").forEach(btn => {
    const text = (btn.innerText || btn.value || btn.getAttribute("aria-label") || "")?.trim();
    if (text && text.length > 0 && text.length < 80 && !buttonSet.has(text) && isVisible(btn)) {
      buttonSet.add(text);
      context.buttons.push(text);
    }
  });
  context.buttons = context.buttons.slice(0, 20);

  // Form fields
  document.querySelectorAll("input:not([type='hidden']), select, textarea").forEach(field => {
    if (!isVisible(field)) return;
    const label = getFieldLabel(field);
    const type = field.tagName === "SELECT" ? "select" : (field.type || field.tagName.toLowerCase());
    if (label || field.placeholder) {
      context.formFields.push({
        type,
        label: label || field.placeholder || field.name || "",
        placeholder: field.placeholder || ""
      });
    }
  });
  context.formFields = context.formFields.slice(0, 15);

  // Body text summary (strip scripts/styles, limit chars)
  const bodyClone = document.body.cloneNode(true);
  bodyClone.querySelectorAll("script, style, noscript, svg, img").forEach(el => el.remove());
  const rawText = bodyClone.innerText || "";
  // Take first meaningful 2500 chars
  context.bodyText = rawText.replace(/\s+/g, " ").trim().substring(0, 2500);

  return context;
}

/**
 * Formats the page context into a prompt-friendly string for the AI.
 */
export function formatContextForPrompt(ctx) {
  let prompt = `=== CURRENT PAGE CONTEXT ===\n`;
  prompt += `URL: ${ctx.url}\n`;
  prompt += `Title: ${ctx.title}\n`;
  if (ctx.metaDescription) prompt += `Description: ${ctx.metaDescription}\n`;
  
  if (ctx.headings.length > 0) {
    prompt += `\nPage Structure (Headings):\n`;
    ctx.headings.forEach(h => {
      prompt += `  ${h.level.toUpperCase()}: ${h.text}\n`;
    });
  }

  if (ctx.navLinks.length > 0) {
    prompt += `\nNavigation Links:\n`;
    ctx.navLinks.slice(0, 15).forEach(link => {
      prompt += `  - "${link.text}"\n`;
    });
  }

  if (ctx.buttons.length > 0) {
    prompt += `\nVisible Buttons/Actions:\n`;
    ctx.buttons.forEach(b => {
      prompt += `  - "${b}"\n`;
    });
  }

  if (ctx.formFields.length > 0) {
    prompt += `\nForms on Page:\n`;
    ctx.formFields.forEach(f => {
      prompt += `  - [${f.type}] ${f.label}\n`;
    });
  }

  if (ctx.bodyText) {
    prompt += `\nPage Content Preview:\n${ctx.bodyText.substring(0, 1500)}\n`;
  }
  
  prompt += `=== END PAGE CONTEXT ===`;
  return prompt;
}

// ---- Helpers ----

function isVisible(el) {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  const style = window.getComputedStyle(el);
  return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
}

function getFieldLabel(field) {
  // Try <label for="id">
  if (field.id) {
    const label = document.querySelector(`label[for="${field.id}"]`);
    if (label) return label.innerText?.trim();
  }
  // Try parent label
  const parentLabel = field.closest("label");
  if (parentLabel) return parentLabel.innerText?.trim();
  // Try aria-label
  if (field.getAttribute("aria-label")) return field.getAttribute("aria-label");
  // Try aria-labelledby
  if (field.getAttribute("aria-labelledby")) {
    const labelEl = document.getElementById(field.getAttribute("aria-labelledby"));
    if (labelEl) return labelEl.innerText?.trim();
  }
  return "";
}
