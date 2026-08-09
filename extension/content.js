// content.js — Injected into all pages to detect distractions and enforce blocking
importScripts("utils/storage.js");

// ─── Extract domain from URL ───
function extractDomain(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "chrome:" || u.protocol === "chrome-extension:" || u.protocol === "about:" || u.protocol === "edge:") return null;
    return u.hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

// ─── Check if a domain is blocked ───
async function isDomainBlocked(domain, settings) {
  if (!domain) return false;

  const blockedDomains = settings.blockedDomains || [];
  for (const blocked of blockedDomains) {
    const blockedDomain = typeof blocked === "object" ? blocked.domain : blocked;
    const isEnabled = typeof blocked === "object" ? blocked.enabled !== false : true;
    if (isEnabled && (domain === blockedDomain || domain.endsWith("." + blockedDomain))) {
      return true;
    }
  }

  return false;
}

// ─── Block the current tab ───
async function blockTab(tabId, domain, reason) {
  const blockedUrl = chrome.runtime.getURL(
    `blocked/blocked.html?domain=${encodeURIComponent(domain)}&reason=${encodeURIComponent(reason)}`
  );
  chrome.tabs.update(tabId, { url: blockedUrl });
}

// ─── Check if page is safe ───
async function isPageSafe(domain, settings) {
  // Always block NSFW/gambling keywords
  const dangerousPatterns = [
    /^porn|\.porn|pornhub|xvideo|xnxx|xhamster|xxx|nsfw|hentai|erotic|fetish|camgirl|camboy|camshow|livecam|livejasmin|chaturbate|stripchat|onlyfans|fansly|redtube|youporn|spankbang|rule34|nhentai|literotica/i,
    /^bet365|^betway|^betmgm|^betonline|^betsafe|^betsson|^betfair|casino|gambl|pokerstars|partypoker|draftkings|fanduel|jackpot|sportsbook|roobet|stake\.com|bovada|1xbet|22bet|slotomania/i,
    /^phish|malware|trojan|warez|torrent.*xxx/i,
  ];

  for (const pattern of dangerousPatterns) {
    if (pattern.test(domain)) return false;
  }

  return true;
}

// ─── Content Script Entry Point ───
(function() {
  const url = window.location.href;
  const domain = extractDomain(url);

  if (!domain) return;

  // Check if blocking is enabled
  chrome.storage.local.get("focusguard_enabled", async (result) => {
    if (!result.focusguard_enabled) return;

    const settings = await Storage.loadSettings();

    // Check if domain is blocked
    const isBlocked = await isDomainBlocked(domain, settings);
    if (isBlocked) {
      const overlay = document.createElement("div");
      overlay.id = "focusguard-blocked-overlay";
      overlay.innerHTML = `
        <div style="
          position: fixed; top: 0; left: 0; width: 100%; height: 100%;
          background: rgba(0,0,0,0.95); z-index: 999999;
          display: flex; align-items: center; justify-content: center;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          color: white; padding: 2rem;
        ">
          <div style="text-align: center; max-width: 600px;">
            <h1 style="font-size: 2rem; margin-bottom: 1rem;">🔒 Site Blocked</h1>
            <p style="font-size: 1.2rem; margin-bottom: 0.5rem;">This site is blocked by FocusGuard</p>
            <p style="font-size: 0.9rem; color: #aaa;">
              ${domain} — This site is on your Focus Guard block list
            </p>
            <button onclick="window.location.reload()" style="
              margin-top: 1rem; padding: 10px 30px; font-size: 1rem;
              background: #3b82f6; color: white; border: none; border-radius: 8px;
              cursor: pointer;
            ">Go Back</button>
          </div>
        </div>
      `;
      document.body.prepend(overlay);
    }
  });
})();