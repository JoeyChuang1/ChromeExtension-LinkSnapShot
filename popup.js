// Utilities
const $ = (id) => document.getElementById(id);

const state = {
  currentWindowOnly: false
};

function setStatus(msg, kind = "") {
  const box = $("status");
  box.className = kind;
  box.textContent = msg;
}

function normalizeLines(text) {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function isHttpUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

async function collectOpenHttpUrls({ currentWindowOnly }) {
  const query = currentWindowOnly ? { currentWindow: true } : {};
  const tabs = await chrome.tabs.query(query);
  const urls = tabs
    .map((t) => t.url || "")
    .filter((u) => typeof u === "string" && isHttpUrl(u));

  // Keep original order but dedupe
  const seen = new Set();
  const orderedUnique = [];
  for (const u of urls) {
    if (!seen.has(u)) {
      seen.add(u);
      orderedUnique.push(u);
    }
  }
  return orderedUnique;
}

async function copyAllLinks() {
  setStatus("Collecting links…");
  try {
    const urls = await collectOpenHttpUrls({ currentWindowOnly: state.currentWindowOnly });

    if (urls.length === 0) {
      setStatus("No http(s) tabs found to copy.", "warn");
      $("linksText").value = "";
      return;
    }

    const text = urls.join("\n");
    $("linksText").value = text;

    // Clipboard write requires user gesture (we're in a button click)
    await navigator.clipboard.writeText(text);

    setStatus(`Copied ${urls.length} link(s) to clipboard.`, "ok");
  } catch (err) {
    console.error(err);
    setStatus("Failed to copy links. See console for details.", "err");
  }
}

async function openLinksFromText() {
  const lines = normalizeLines($("linksText").value);
  if (lines.length === 0) {
    setStatus("Paste links into the box first.", "warn");
    return;
  }

  // Validate + dedupe
  const unique = [];
  const seen = new Set();
  for (const line of lines) {
    if (isHttpUrl(line) && !seen.has(line)) {
      seen.add(line);
      unique.push(line);
    }
  }

  if (unique.length === 0) {
    setStatus("No valid http(s) links found.", "warn");
    return;
  }

  setStatus(`Opening ${unique.length} link(s)…`);

  // Open in batches to avoid overwhelming the browser
  const batchSize = 10;
  const delayMs = 100;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  try {
    for (let i = 0; i < unique.length; i += batchSize) {
      const batch = unique.slice(i, i + batchSize);
      await Promise.all(
        batch.map((url) =>
          chrome.tabs.create({ url, active: false }).catch((e) => {
            console.warn("Failed to open:", url, e);
          })
        )
      );
      // Small pause between batches
      if (i + batchSize < unique.length) {
        await sleep(delayMs);
      }
    }

    setStatus(`Opened ${unique.length} tab(s).`, "ok");
  } catch (err) {
    console.error(err);
    setStatus("Failed to open some tabs. See console for details.", "err");
  }
}

// Wire up UI
document.addEventListener("DOMContentLoaded", () => {
  $("currentWindowOnly").addEventListener("change", (e) => {
    state.currentWindowOnly = e.target.checked;
  });

  $("copyBtn").addEventListener("click", copyAllLinks);
  $("openBtn").addEventListener("click", openLinksFromText);
});
