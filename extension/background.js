// background.js — Service worker V3: tracking, focus, blocking, notifications, shortcuts
importScripts("utils/storage.js", "utils/categories.js", "utils/scoring.js", "utils/insights.js", "utils/achievements.js", "utils/popular-sites.js");

// ─── NSFW/Gambling Keyword patterns for runtime detection ───
const NSFW_KEYWORDS = /^porn|\.porn|pornhub|xvideo|xnxx|xhamster|xxx|nsfw|hentai|erotic|fetish|camgirl|camboy|camshow|livecam|livejasmin|chaturbate|stripchat|onlyfans|fansly|redtube|youporn|spankbang|rule34|nhentai|literotica/i;
const GAMBLING_KEYWORDS = /^bet365|^betway|^betmgm|^betonline|^betsafe|^betsson|^betfair|casino|gambl|pokerstars|partypoker|draftkings|fanduel|jackpot|sportsbook|roobet|stake\.com|bovada|1xbet|22bet|slotomania/i;
const SCAM_KEYWORDS = /^phish|malware|trojan|warez|torrent.*xxx/i;

// ─── State (in-memory, rebuilt from storage on wake) ───
let currentSession = null;
let recentDomains = [];
let idleState = "active";

// ─── Initialization ───
chrome.runtime.onInstalled.addListener(async (details) => {
  console.log("[FocusGuard] Installed / Updated");
  await Storage.updateStreak();
  await ensureAlarms();
  await initSystemBlocklist();
  await applyPersistentBlockRules();

  if (details.reason === "install") {
    const { focusguard_onboarded } = await chrome.storage.local.get("focusguard_onboarded");
    if (!focusguard_onboarded) {
      chrome.tabs.create({ url: chrome.runtime.getURL("onboarding/onboarding.html") });
    }
  }
});

chrome.runtime.onStartup.addListener(async () => {
  console.log("[FocusGuard] Browser started");
  await Storage.updateStreak();
  await ensureAlarms();
  await initSystemBlocklist();
  await applyPersistentBlockRules();
});

// ─── System Blocklist: Permanently block all Adult + Gambling domains ───
async function initSystemBlocklist() {
  const settings = await Storage.getSettings();
  const blockedDomains = settings.blockedDomains || [];

  const adultDomains = [...(CategoryPatterns["Adult"] || []), ...(DistractionDefaults["Adult"] || [])];
  const gamblingDomains = [...(CategoryPatterns["Gambling"] || []), ...(DistractionDefaults["Gambling"] || [])];
  const systemDomains = [...new Set([...adultDomains, ...gamblingDomains])];

  let changed = false;
  for (const domain of systemDomains) {
    const existingIdx = blockedDomains.findIndex(b => {
      const d = typeof b === "string" ? b : b.domain;
      return d === domain;
    });

    if (existingIdx === -1) {
      blockedDomains.push({
        domain,
        enabled: true,
        locked: true,
        systemDefault: true,
        addedAt: new Date().toISOString(),
      });
      changed = true;
    } else {
      const entry = blockedDomains[existingIdx];
      if (typeof entry === "string") {
        blockedDomains[existingIdx] = {
          domain: entry,
          enabled: true,
          locked: true,
          systemDefault: true,
          addedAt: new Date().toISOString(),
        };
        changed = true;
      } else if (!entry.systemDefault || !entry.locked || entry.enabled === false) {
        entry.systemDefault = true;
        entry.locked = true;
        entry.enabled = true;
        changed = true;
      }
    }
  }

  if (changed) {
    settings.blockedDomains = blockedDomains;
    settings.strictSafetyMode = true;
    await Storage.saveSettings(settings);
  }

  console.log(`[FocusGuard] System blocklist initialized: ${systemDomains.length} domains protected`);
}

async function ensureAlarms() {
  chrome.alarms.create("session_tick", { periodInMinutes: 1/6 });
  chrome.alarms.create("daily_reset", { periodInMinutes: 60 });
  chrome.alarms.create("schedule_check", { periodInMinutes: 1 });
}

// ─── Tab Tracking ───
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    handleTabChange(tab);
  } catch (e) {}
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.active) {
    handleTabChange(tab);
  }
});

// ─── Strict Navigation Interception (webNavigation) ───
chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
  if (details.frameId !== 0) return;

  const { focusguard_enabled } = await chrome.storage.local.get("focusguard_enabled");
  if (focusguard_enabled === false) return;

  try {
    const url = details.url;
    if (!url || url.startsWith("chrome") || url.startsWith("about:") || url.startsWith("edge:")) return;

    const domain = extractDomain(url);
    if (!domain) return;

    if (isDangerousByKeyword(domain)) {
      redirectToBlocked(details.tabId, domain, "FocusGuard Safety Shield — this site is permanently blocked");
      return;
    }

    const focusState = await Storage.getFocusState();
    if (!focusState.active) {
      await checkSystemBlocks(domain, details.tabId);
      return;
    }

    const allowedSites = focusState.allowedSites || [];
    if (allowedSites.length > 0) {
      const isAllowed = isDomainAllowed(domain, allowedSites);
      if (!isAllowed) {
        redirectToBlocked(details.tabId, domain, "Not in your Allowed Sites list — only whitelisted sites can be accessed during Focus Mode");
        return;
      }
      return;
    }

    const blockedSites = focusState.blockedSites || [];
    if (blockedSites.length > 0) {
      const isBlocked = isDomainInList(domain, blockedSites);
      if (isBlocked) {
        redirectToBlocked(details.tabId, domain, "This site is on your Focus Mode block list");
        return;
      }
    }

    const settings = await Storage.getSettings();
    const category = Categories.categorize(domain, settings.categoryOverrides);
    if (Categories.isDistraction(category)) {
      redirectToBlocked(details.tabId, domain, `Focus Mode active — ${category} sites are blocked`);
      return;
    }
    if (Categories.isDangerous(category)) {
      redirectToBlocked(details.tabId, domain, `Focus Mode active — ${category} content is blocked`);
      return;
    }
  } catch (e) {
    console.log("[FocusGuard] webNavigation error:", e);
  }
});

chrome.webNavigation.onCommitted.addListener(async (details) => {
  if (details.frameId !== 0) return;
  if (details.transitionType === "auto_subframe") return;

  const { focusguard_enabled } = await chrome.storage.local.get("focusguard_enabled");
  if (focusguard_enabled === false) return;

  try {
    const url = details.url;
    if (!url || url.startsWith("chrome") || url.startsWith("about:") || url.startsWith("edge:")) return;

    const domain = extractDomain(url);
    if (!domain) return;

    if (isDangerousByKeyword(domain)) {
      redirectToBlocked(details.tabId, domain, "FocusGuard Safety Shield — this site is permanently blocked");
      return;
    }

    const focusState = await Storage.getFocusState();
    if (!focusState.active) return;

    const allowedSites = focusState.allowedSites || [];
    if (allowedSites.length > 0) {
      const isAllowed = isDomainAllowed(domain, allowedSites);
      if (!isAllowed) {
        redirectToBlocked(details.tabId, domain, "Not in your Allowed Sites list — only whitelisted sites can be accessed during Focus Mode");
      }
      return;
    }
  } catch (e) {}
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    await commitSession();
    currentSession = null;
  } else {
    try {
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      if (tab) handleTabChange(tab);
    } catch (e) {}
  }
});

// ─── Idle Detection ───
chrome.idle.setDetectionInterval(60);
chrome.idle.onStateChanged.addListener(async (state) => {
  idleState = state;
  if (state === "idle" || state === "locked") {
    await commitSession();
    currentSession = null;
  } else if (state === "active") {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) handleTabChange(tab);
    } catch (e) {}
  }
});

// ─── Core Tracking Logic ───
function extractDomain(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "chrome:" || u.protocol === "chrome-extension:" || u.protocol === "about:" || u.protocol === "edge:") return null;
    return u.hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function normalizeDomain(d) {
  return d.replace(/^www\./, "").toLowerCase();
}

function isDomainInList(domain, list) {
  const d = normalizeDomain(domain);
  return list.some(s => {
    const ns = normalizeDomain(s);
    return d === ns || d.endsWith("." + ns);
  });
}

function isDomainAllowed(domain, allowedSites) {
  const d = normalizeDomain(domain);
  return allowedSites.some(s => {
    const ns = normalizeDomain(s);
    return d === ns || d.endsWith("." + ns);
  });
}

function isDangerousByKeyword(domain) {
  const d = normalizeDomain(domain);
  return NSFW_KEYWORDS.test(d) || GAMBLING_KEYWORDS.test(d) || SCAM_KEYWORDS.test(d);
}

async function checkSystemBlocks(domain, tabId) {
  const settings = await Storage.getSettings();

  if (settings.strictSafetyMode !== false) {
    const category = Categories.categorize(domain, settings.categoryOverrides);
    if (Categories.isDangerous(category)) {
      redirectToBlocked(tabId, domain, `FocusGuard Safety Shield — ${category} content is permanently blocked`);
      return;
    }
  }

  const blockedDomains = settings.blockedDomains || [];
  for (const blocked of blockedDomains) {
    const blockedDomain = typeof blocked === "object" ? blocked.domain : blocked;
    const isEnabled = typeof blocked === "object" ? blocked.enabled !== false : true;
    if (isEnabled && (domain === blockedDomain || domain.endsWith("." + blockedDomain))) {
      const isSystem = typeof blocked === "object" && blocked.systemDefault;
      const reason = isSystem
        ? "FocusGuard Safety Shield — this site is permanently blocked"
        : "This site is on your block list";
      redirectToBlocked(tabId, domain, reason);
      return;
    }
  }
}

async function handleTabChange(tab) {
  if (idleState !== "active") return;

  const { focusguard_enabled } = await chrome.storage.local.get("focusguard_enabled");
  if (focusguard_enabled === false) return;

  const domain = extractDomain(tab.url || "");
  if (!domain) {
    await commitSession();
    currentSession = null;
    return;
  }

  if (currentSession && currentSession.domain === domain) return;

  const prevDomain = currentSession ? currentSession.domain : null;
  await commitSession();

  if (prevDomain && prevDomain !== domain) {
    await recordCategoryTransition(prevDomain, domain);
  }

  currentSession = {
    domain,
    startTime: Date.now(),
    tabId: tab.id,
  };

  trackDomainSwitch(domain);
  await checkBlocking(domain, tab.id);
}

async function recordCategoryTransition(fromDomain, toDomain) {
  try {
    const settings = await Storage.getSettings();
    const fromCat = Categories.categorize(fromDomain, settings.categoryOverrides);
    const toCat = Categories.categorize(toDomain, settings.categoryOverrides);
    if (fromCat === toCat) return;

    const usage = await Storage.getTodayUsage();
    if (!usage.categoryTransitions) usage.categoryTransitions = {};
    const key = `${fromCat}→${toCat}`;
    usage.categoryTransitions[key] = (usage.categoryTransitions[key] || 0) + 1;
    await Storage.saveTodayUsage(usage);
  } catch (e) {}
}

async function commitSession() {
  if (!currentSession) return;

  const now = Date.now();
  const elapsed = (now - currentSession.startTime) / 1000 / 60;
  if (elapsed < 0.03) return;

  const usage = await Storage.getTodayUsage();
  const settings = await Storage.getSettings();
  const domain = currentSession.domain;
  const category = Categories.categorize(domain, settings.categoryOverrides);

  if (!usage.domains[domain]) {
    usage.domains[domain] = { time: 0, category, visits: 0, firstSeen: now, lastSeen: now };
  }
  usage.domains[domain].time += elapsed;
  usage.domains[domain].lastSeen = now;
  if (!currentSession.committed) {
    usage.domains[domain].visits += 1;
    currentSession.committed = true;
  }
  usage.domains[domain].category = category;

  usage.totalActive += elapsed;

  if (Categories.isProductive(category)) {
    usage.focusTime += elapsed;
  } else if (Categories.isDistraction(category)) {
    usage.distractedTime += elapsed;
  }
  if (!usage.neutralTime) usage.neutralTime = 0;
  if (Categories.isNeutral(category)) {
    usage.neutralTime += elapsed;
  }

  const hour = new Date().getHours();
  if (usage.hourlyActivity && usage.hourlyActivity[hour]) {
    if (Categories.isProductive(category)) {
      usage.hourlyActivity[hour].productive += elapsed;
    } else if (Categories.isDistraction(category)) {
      usage.hourlyActivity[hour].distracted += elapsed;
    }
    if (!usage.hourlyActivity[hour].total) usage.hourlyActivity[hour].total = 0;
    usage.hourlyActivity[hour].total += elapsed;
  }

  usage.score = Scoring.calculate(usage);
  await Storage.saveTodayUsage(usage);

  if (currentSession) currentSession.startTime = now;

  await checkDailyLimit(domain, usage.domains[domain].time, settings);
}

function trackDomainSwitch(domain) {
  const now = Date.now();
  recentDomains.push({ domain, time: now });
  const tenMinAgo = now - 10 * 60 * 1000;
  recentDomains = recentDomains.filter((d) => d.time > tenMinAgo);

  if (recentDomains.length >= 4) {
    const domainCounts = {};
    recentDomains.forEach((d) => {
      domainCounts[d.domain] = (domainCounts[d.domain] || 0) + 1;
    });
    const uniqueDomains = Object.keys(domainCounts).length;
    const hasRepeats = Object.values(domainCounts).some((c) => c >= 2);
    if (uniqueDomains >= 4 && hasRepeats) {
      recordDistractionLoop(recentDomains.map((d) => d.domain));
      recentDomains = [];
    }
  }
}

async function recordDistractionLoop(domains) {
  const usage = await Storage.getTodayUsage();
  const now = new Date();
  usage.distractionLoops.push({
    time: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    domains: [...new Set(domains)],
    duration: "~10 min",
    severity: domains.length >= 5 ? "high" : "medium",
  });
  await Storage.saveTodayUsage(usage);
  chrome.action.setBadgeText({ text: "!" });
  chrome.action.setBadgeBackgroundColor({ color: "#ef4444" });
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 30000);

  await sendNotification("distraction", "Distraction Loop Detected", "You're rapidly switching between distracting sites. Stay focused!");
}

async function sendNotification(type, title, message) {
  const settings = await Storage.getSettings();
  const notifSettings = settings.notifications || {};

  if (type === "focus_complete" && notifSettings.focusComplete === false) return;
  if (type === "daily_limit" && notifSettings.dailyLimit === false) return;
  if (type === "distraction" && notifSettings.distractionLoop === false) return;

  try {
    chrome.notifications.create(`fg_${type}_${Date.now()}`, {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title,
      message,
      priority: 1,
    });
  } catch(e) {
    console.log("[FocusGuard] Notification error:", e);
  }
}

async function checkBlocking(domain, tabId) {
  const settings = await Storage.getSettings();
  const focusState = await Storage.getFocusState();

  if (isDangerousByKeyword(domain)) {
    redirectToBlocked(tabId, domain, "FocusGuard Safety Shield — this site is permanently blocked");
    return;
  }

  if (focusState.active) {
    const allowedSites = focusState.allowedSites || [];
    const blockedSites = focusState.blockedSites || [];

    if (allowedSites.length > 0) {
      const isAllowed = isDomainAllowed(domain, allowedSites);
      if (!isAllowed) {
        redirectToBlocked(tabId, domain, "Not in your Allowed Sites list — only whitelisted sites can be accessed during Focus Mode");
        return;
      }
      return;
    }

    if (blockedSites.length > 0) {
      const isBlocked = isDomainInList(domain, blockedSites);
      if (isBlocked) {
        redirectToBlocked(tabId, domain, "This site is on your Focus Mode block list");
        return;
      }
    }

    const category = Categories.categorize(domain, settings.categoryOverrides);
    if (Categories.isDistraction(category)) {
      redirectToBlocked(tabId, domain, `Focus Mode active — ${category} sites are blocked`);
      return;
    }

    if (Categories.isDangerous(category)) {
      redirectToBlocked(tabId, domain, `Focus Mode active — ${category} content is blocked`);
      return;
    }
  }

  if (settings.strictSafetyMode !== false) {
    const category = Categories.categorize(domain, settings.categoryOverrides);
    if (Categories.isDangerous(category)) {
      redirectToBlocked(tabId, domain, `FocusGuard Safety Shield — ${category} content is permanently blocked`);
      return;
    }
  }

  const blockedDomains = settings.blockedDomains || [];
  for (const blocked of blockedDomains) {
    const blockedDomain = typeof blocked === "object" ? blocked.domain : blocked;
    const isEnabled = typeof blocked === "object" ? blocked.enabled !== false : true;
    if (isEnabled && (domain === blockedDomain || domain.endsWith("." + blockedDomain))) {
      redirectToBlocked(tabId, domain, "This site is on your block list");
      return;
    }
  }

  const now = new Date();
  const currentDay = now.getDay();
  const currentTime = now.getHours() * 60 + now.getMinutes();

  for (const schedule of (settings.scheduledBlocks || [])) {
    if (!schedule.days.includes(currentDay)) continue;
    const [startH, startM] = schedule.startTime.split(":").map(Number);
    const [endH, endM] = schedule.endTime.split(":").map(Number);
    const startMin = startH * 60 + startM;
    const endMin = endH * 60 + (endM || 0);
    if (currentTime >= startMin && currentTime < endMin) {
      if (schedule.type === "block-all" || (schedule.domains && schedule.domains.includes("__all_distractions__"))) {
        const cat = Categories.categorize(domain, settings.categoryOverrides);
        if (Categories.isDistraction(cat)) {
          redirectToBlocked(tabId, domain, "Scheduled block: All distractions blocked");
          return;
        }
      } else if (schedule.presetKey) {
        const presets = await Storage.getPresets();
        const preset = presets[schedule.presetKey];
        if (preset) {
          if (preset.mode === "allow" && !preset.allowedSites.some(s => domain.includes(s) || s.includes(domain))) {
            redirectToBlocked(tabId, domain, `Scheduled ${preset.name}: Not in allowed list`);
            return;
          } else if (preset.mode === "block" && preset.blockedSites.some(s => domain.includes(s) || s.includes(domain))) {
            redirectToBlocked(tabId, domain, `Scheduled ${preset.name}: Site is blocked`);
            return;
          }
        }
      } else if (schedule.domains && schedule.domains.includes(domain)) {
        redirectToBlocked(tabId, domain, "Scheduled block active");
        return;
      }
    }
  }

  const windDownPhase = await Storage.get("focusguard_winddown_phase");
  if (windDownPhase && windDownPhase !== "none") {
    const category = Categories.categorize(domain, settings.categoryOverrides);
    if (windDownPhase === "bedtime" || windDownPhase === "hard") {
      if (Categories.isDistraction(category)) {
        redirectToBlocked(tabId, domain, "🌙 Wind-Down Mode — it's almost bedtime. Distracting sites are blocked.");
        return;
      }
    } else if (windDownPhase === "soft") {
      if (["Entertainment", "Social"].includes(category)) {
        redirectToBlocked(tabId, domain, "🌙 Wind-Down Mode — entertainment and social sites are soft-blocked as bedtime approaches.");
        return;
      }
    }
    if (windDownPhase === "warning") {
      const cat = Categories.categorize(domain, settings.categoryOverrides);
      if (Categories.isDistraction(cat) || Categories.isDangerous(cat)) {
        redirectToBlocked(tabId, domain, "🌙 Wind-Down Mode — distractions are now blocked as bedtime approaches.");
        return;
      }
    }
  }
}

async function checkDailyLimit(domain, totalMinutes, settings) {
  const limit = settings.dailyLimits[domain];
  if (!limit) return;

  const notifiedKey = `limit_notified_${Storage.todayKey()}`;
  const notified = (await Storage.get(notifiedKey)) || {};
  const domainNotified = notified[domain] || {};
  const pct = Math.round((totalMinutes / limit) * 100);

  if (pct >= 80 && pct < 100 && !domainNotified.at80) {
    await sendNotification("daily_limit", "⚠️ 80% Limit Reached", `You've used ${Math.round(totalMinutes)}/${limit} min on ${domain}`);
    domainNotified.at80 = true;
    notified[domain] = domainNotified;
    await Storage.set(notifiedKey, notified);
    broadcastLimitWarning(domain, pct, limit, totalMinutes);
  }

  if (pct >= 100 && !domainNotified.at100) {
    await sendNotification("daily_limit", "🚫 Daily Limit Reached", `${domain} is now blocked — ${limit} min limit exceeded`);
    domainNotified.at100 = true;
    notified[domain] = domainNotified;
    await Storage.set(notifiedKey, notified);
    broadcastLimitWarning(domain, 100, limit, totalMinutes);
  }

  if (totalMinutes >= limit) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && extractDomain(tab.url) === domain) {
        redirectToBlocked(tab.id, domain, `Daily limit of ${limit} minutes reached`);
      }
    } catch (e) {}
  }
}

function broadcastLimitWarning(domain, pct, limit, used) {
  chrome.runtime.sendMessage({
    type: "LIMIT_WARNING",
    domain,
    pct,
    limit,
    used: Math.round(used),
  }).catch(() => {});
}

function redirectToBlocked(tabId, domain, reason) {
  const blockedUrl = chrome.runtime.getURL(
    `blocked/blocked.html?domain=${encodeURIComponent(domain)}&reason=${encodeURIComponent(reason)}`
  );
  chrome.tabs.update(tabId, { url: blockedUrl });
}

// ─── Focus Mode ───
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "focus_tick") {
    const state = await Storage.getFocusState();
    if (!state.active || state.paused) return;
    state.remaining -= 1;
    if (state.remaining <= 0) {
      await completeFocusSession(state, "completed");
    } else {
      await Storage.saveFocusState(state);
      chrome.action.setBadgeText({ text: `${state.remaining}m` });
      chrome.action.setBadgeBackgroundColor({ color: "#3b82f6" });
    }
  }
  if (alarm.name === "session_tick") {
    await commitSession();
  }
  if (alarm.name === "break_tick") {
    const breakState = await Storage.get("focusguard_break");
    if (breakState && breakState.active) {
      breakState.remaining -= 1;
      if (breakState.remaining <= 0) {
        await Storage.set("focusguard_break", { active: false, remaining: 0, type: null });
        chrome.action.setBadgeText({ text: "" });
        await sendNotification("focus_complete", "Break Complete", "Time to start your next focus session!");
      } else {
        await Storage.set("focusguard_break", breakState);
        chrome.action.setBadgeText({ text: `☕${breakState.remaining}` });
        chrome.action.setBadgeBackgroundColor({ color: "#34D399" });
      }
    }
  }
  if (alarm.name === "schedule_check") {
    await checkScheduleAutoDeploy();
    await checkWindDown();
  }
});

async function checkScheduleAutoDeploy() {
  try {
    const { focusguard_enabled } = await chrome.storage.local.get("focusguard_enabled");
    if (focusguard_enabled === false) return;

    const settings = await Storage.getSettings();
    const blocks = settings.scheduledBlocks || [];
    if (!blocks.length) return;

    const now = new Date();
    const currentDay = now.getDay();
    const currentHour = now.getHours();
    const currentMin = now.getMinutes();
    const currentTime = currentHour * 60 + currentMin;

    const deployedKey = `schedule_deployed_${Storage.todayKey()}`;
    const deployed = (await Storage.get(deployedKey)) || {};

    for (const block of blocks) {
      if (!block.days || !block.days.includes(currentDay)) continue;
      if (!block.autoDeploy) continue;

      const [startH, startM] = block.startTime.split(":").map(Number);
      const [endH, endM] = block.endTime.split(":").map(Number);
      const startMin = startH * 60 + (startM || 0);
      const endMin = endH * 60 + (endM || 0);
      const duration = endMin - startMin;

      if (currentTime === startMin - 5 && !deployed[`warn_${block.id}`]) {
        const typeName = block.type === "block-all" ? "Block All Distractions" :
          block.presetKey === "work" ? "Work Mode" : block.presetKey === "study" ? "Study Mode" : "Scheduled Block";
        await sendNotification("schedule_warning", "⏰ Scheduled Block in 5 Minutes",
          `${typeName} starts at ${block.startTime}. Get ready!`);
        deployed[`warn_${block.id}`] = true;
        await Storage.set(deployedKey, deployed);
      }

      if (currentTime >= startMin && currentTime < startMin + 2 && !deployed[`deploy_${block.id}`]) {
        deployed[`deploy_${block.id}`] = true;
        await Storage.set(deployedKey, deployed);

        const focusState = await Storage.getFocusState();
        if (focusState.active) continue;

        if (block.presetKey && block.presetKey !== "block-all") {
          const presets = await Storage.getPresets();
          const preset = presets[block.presetKey];
          if (preset) {
            await startFocusMode(
              duration > 0 ? duration : preset.duration,
              [],
              preset.mode === "block" ? preset.blockedSites : [],
              preset.mode === "allow" ? preset.allowedSites : []
            );
            preset.enabled = true;
            presets[block.presetKey] = preset;
            await Storage.savePresets(presets);
            await Storage.setActivePreset(block.presetKey);

            chrome.action.setBadgeText({ text: block.presetKey === "work" ? "💼" : "📚" });
            chrome.action.setBadgeBackgroundColor({ color: preset.color });

            await sendNotification("schedule_deploy", `${preset.name} Auto-Started`,
              `Your scheduled ${preset.name} session (${duration}min) has begun. Stay focused!`);
          }
        } else {
          await startFocusMode(duration > 0 ? duration : 60, [], [], []);
          await sendNotification("schedule_deploy", "🚫 Scheduled Block Active",
            `All distractions are now blocked for ${duration > 0 ? duration : 60} minutes.`);
        }
      }
    }
  } catch (e) {
    console.warn("[FocusGuard] Schedule auto-deploy error:", e);
  }
}

async function checkWindDown() {
  try {
    const { focusguard_enabled } = await chrome.storage.local.get("focusguard_enabled");
    if (focusguard_enabled === false) return;

    const settings = await Storage.getSettings();
    const windDown = settings.windDown;
    if (!windDown || !windDown.enabled) return;

    const now = new Date();
    const currentDay = now.getDay();
    const currentMin = now.getHours() * 60 + now.getMinutes();

    const activeDays = windDown.days || [0, 1, 2, 3, 4, 5, 6];
    if (!activeDays.includes(currentDay)) return;

    const [bedH, bedM] = windDown.bedtime.split(":").map(Number);
    const bedtimeMin = bedH * 60 + (bedM || 0);

    const totalLeadMin = windDown.leadTime || 60;
    const warningStart = bedtimeMin - totalLeadMin;
    const softBlockStart = bedtimeMin - Math.floor(totalLeadMin * 0.5);
    const hardBlockStart = bedtimeMin - Math.floor(totalLeadMin * 0.17);

    const windDownNotifKey = `winddown_notif_${Storage.todayKey()}`;
    const notified = (await Storage.get(windDownNotifKey)) || {};

    let phase = "none";
    if (currentMin >= bedtimeMin) {
      phase = "bedtime";
    } else if (currentMin >= hardBlockStart) {
      phase = "hard";
    } else if (currentMin >= softBlockStart) {
      phase = "soft";
    } else if (currentMin >= warningStart) {
      phase = "warning";
    }

    await Storage.set("focusguard_winddown_phase", phase);

    if (phase === "warning" && !notified.warning) {
      await sendNotification("winddown", "🌙 Wind-Down Starting",
        `Bedtime is in ${bedtimeMin - currentMin} minutes. Entertainment sites will show warnings.`);
      notified.warning = true;
      await Storage.set(windDownNotifKey, notified);
    }
    if (phase === "soft" && !notified.soft) {
      await sendNotification("winddown", "🌙 Wind-Down: Soft Block",
        `${bedtimeMin - currentMin} minutes to bedtime. Social and entertainment sites are now soft-blocked.`);
      notified.soft = true;
      await Storage.set(windDownNotifKey, notified);
    }
    if (phase === "hard" && !notified.hard) {
      await sendNotification("winddown", "🌙 Wind-Down: Hard Block",
        `Only ${bedtimeMin - currentMin} minutes to bedtime. All distracting sites are now blocked.`);
      notified.hard = true;
      await Storage.set(windDownNotifKey, notified);
    }
  } catch (e) {
    console.warn("[FocusGuard] Wind-down check error:", e);
  }
}

async function startFocusMode(duration, tasks = [], blockedSites = [], allowedSites = []) {
  const state = {
    active: true,
    startTime: Date.now(),
    duration,
    remaining: duration,
    tasks: tasks.map((t, i) => ({ id: i, text: t, done: false })),
    interruptions: 0,
    paused: false,
    blockedSites: blockedSites || [],
    allowedSites: allowedSites || [],
  };
  await Storage.saveFocusState(state);
  chrome.alarms.create("focus_tick", { periodInMinutes: 1 });
  chrome.action.setBadgeText({ text: `${duration}m` });
  chrome.action.setBadgeBackgroundColor({ color: "#3b82f6" });

  await applyFocusBlockingRules(allowedSites || [], blockedSites || []);
}

async function stopFocusMode() {
  const state = await Storage.getFocusState();
  if (state.active) {
    await completeFocusSession(state, "failed");
  }
}

async function completeFocusSession(state, status) {
  const usage = await Storage.getTodayUsage();
  const elapsed = state.duration - state.remaining;
  const tasksCompleted = state.tasks.filter((t) => t.done).length;

  usage.focusSessions.push({
    start: new Date(state.startTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    duration: elapsed,
    tasksCompleted,
    totalTasks: state.tasks.length,
    interruptions: state.interruptions,
    status,
  });

  usage.score = Scoring.calculate(usage);
  await Storage.saveTodayUsage(usage);

  await Storage.saveFocusState({
    active: false, startTime: null, duration: 0, remaining: 0,
    tasks: [], interruptions: 0, paused: false,
    blockedSites: [], allowedSites: [],
  });

  chrome.alarms.clear("focus_tick");
  chrome.action.setBadgeText({ text: "" });

  await clearFocusBlockingRules();

  if (status === "completed") {
    await Storage.updateStreak();
    await sendNotification("focus_complete", "Focus Session Complete! 🎯", `You completed ${elapsed} minutes of focused work.`);

    const pomodoroCount = await Storage.get("focusguard_pomodoro_count") || 0;
    const newCount = pomodoroCount + 1;
    await Storage.set("focusguard_pomodoro_count", newCount);

    const breakDuration = (newCount % 4 === 0) ? 15 : 5;
    const breakState = { active: true, remaining: breakDuration, type: newCount % 4 === 0 ? "long" : "short" };
    await Storage.set("focusguard_break", breakState);
    chrome.alarms.create("break_tick", { periodInMinutes: 1 });
    chrome.action.setBadgeText({ text: `☕${breakDuration}` });
    chrome.action.setBadgeBackgroundColor({ color: "#34D399" });
  }
}

// ─── DeclarativeNetRequest: Network-Level Blocking for Focus Mode ───
const FOCUS_RULE_BASE_ID = 10000;

async function applyFocusBlockingRules(allowedSites, blockedSites) {
  try {
    await clearFocusBlockingRules();

    const rules = [];
    let ruleId = FOCUS_RULE_BASE_ID;

    if (allowedSites && allowedSites.length > 0) {
      rules.push({
        id: ruleId++,
        priority: 1,
        action: { type: "block" },
        condition: {
          urlFilter: "|http",
          resourceTypes: ["main_frame"],
        },
      });

      rules.push({
        id: ruleId++,
        priority: 1,
        action: { type: "block" },
        condition: {
          urlFilter: "|https",
          resourceTypes: ["main_frame"],
        },
      });

      for (const site of allowedSites) {
        const clean = normalizeDomainInput(site);
        if (!clean) continue;
        const domains = [clean];
        if (!clean.startsWith("www.")) {
          domains.push("www." + clean);
        }
        const allTypes = ["main_frame", "sub_frame", "stylesheet", "script", "image", "font", "xmlhttprequest", "ping", "media", "websocket", "other"];
        rules.push({
          id: ruleId++,
          priority: 10,
          action: { type: "allow" },
          condition: {
            requestDomains: domains,
            resourceTypes: allTypes,
          },
        });
      }

      rules.push({
        id: ruleId++,
        priority: 10,
        action: { type: "allow" },
        condition: {
          urlFilter: "chrome-extension://*",
          resourceTypes: ["main_frame"],
        },
      });
    } else if (blockedSites && blockedSites.length > 0) {
      const allResourceTypes = ["main_frame", "sub_frame", "stylesheet", "script", "image", "font", "xmlhttprequest", "ping", "media", "websocket", "other"];
      for (const site of blockedSites) {
        const clean = normalizeDomainInput(site);
        if (!clean) continue;
        const domains = [clean];
        if (!clean.startsWith("www.")) {
          domains.push("www." + clean);
        }
        rules.push({
          id: ruleId++,
          priority: 1,
          action: { type: "block" },
          condition: {
            requestDomains: domains,
            resourceTypes: allResourceTypes,
          },
        });
      }
    }

    if (rules.length > 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: rules.map(r => r.id),
        addRules: rules,
      });
      console.log(`[FocusGuard] Applied ${rules.length} declarativeNetRequest rules`);
    }
  } catch (e) {
    console.log("[FocusGuard] declarativeNetRequest error:", e);
  }
}

async function clearFocusBlockingRules() {
  try {
    const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
    const focusRuleIds = existingRules
      .filter(r => r.id >= FOCUS_RULE_BASE_ID && r.id < FOCUS_RULE_BASE_ID + 1000)
      .map(r => r.id);

    if (focusRuleIds.length > 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: focusRuleIds,
      });
      console.log(`[FocusGuard] Cleared ${focusRuleIds.length} focus blocking rules`);
    }
  } catch (e) {
    console.log("[FocusGuard] Error clearing rules:", e);
  }
}

async function applyPersistentBlockRules() {
  try {
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const persistentIds = existing
      .filter(r => r.id >= 20000 && r.id < 25000)
      .map(r => r.id);
    if (persistentIds.length > 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: persistentIds });
    }

    const settings = await Storage.getSettings();
    const blockedDomains = settings.blockedDomains || [];
    const allResourceTypes = ["main_frame", "sub_frame", "stylesheet", "script", "image", "font", "xmlhttprequest", "ping", "media", "websocket", "other"];
    const rules = [];
    let ruleId = 20000;

    for (const blocked of blockedDomains) {
      const domain = typeof blocked === "object" ? blocked.domain : blocked;
      const enabled = typeof blocked === "object" ? blocked.enabled !== false : true;
      if (!enabled) continue;

      const domains = [domain];
      if (!domain.startsWith("www.")) domains.push("www." + domain);

      rules.push({
        id: ruleId++,
        priority: 5,
        action: { type: "block" },
        condition: {
          requestDomains: domains,
          resourceTypes: allResourceTypes,
        },
      });

      if (ruleId >= 20000 + 25000 - 1) break;
    }

    if (rules.length > 0) {
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: rules.map(r => r.id),
        addRules: rules,
      });
    }
    console.log(`[FocusGuard] Applied ${rules.length} persistent block rules`);
  } catch (e) {
    console.log("[FocusGuard] Persistent block rules error:", e);
  }
}

// ─── Keyboard Shortcuts ───
chrome.commands.onCommand.addListener(async (command) => {
  if (command === "toggle-focus") {
    const state = await Storage.getFocusState();
    if (state.active) {
      await stopFocusMode();
    } else {
      const settings = await Storage.getSettings();
      await startFocusMode(settings.focusDefaults.duration);
    }
  } else if (command === "block-current") {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.url) {
        const domain = extractDomain(tab.url);
        if (domain) {
          const settings = await Storage.getSettings();
          const blockedDomains = settings.blockedDomains || [];
          const isDomainStr = blockedDomains.some(b => (typeof b === "string" ? b : b.domain) === domain);
          if (!isDomainStr) {
            blockedDomains.push({ domain, enabled: true, addedAt: new Date().toISOString() });
            settings.blockedDomains = blockedDomains;
            await Storage.saveSettings(settings);
          }
        }
      }
    } catch(e) {}
  }
});

// ─── Message Handler ───
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  handleMessage(msg).then(sendResponse);
  return true;
});

async function handleMessage(msg) {
  switch (msg.action) {
    case "getTodayUsage":
      return await Storage.getTodayUsage();

    case "getWeekUsage":
      return await Storage.getLastNDays(7);

    case "getSettings":
      return await Storage.getSettings();

    case "saveSettings":
      await Storage.saveSettings(msg.settings);
      return { success: true };

    case "getFocusState":
      return await Storage.getFocusState();

    case "startFocus":
      await startFocusMode(msg.duration, msg.tasks || [], msg.blockedSites || [], msg.allowedSites || []);
      return { success: true };

    case "stopFocus":
      await stopFocusMode();
      return { success: true };

    case "pauseFocus": {
      const state = await Storage.getFocusState();
      state.paused = !state.paused;
      if (!state.paused) state.interruptions += 1;
      await Storage.saveFocusState(state);
      return state;
    }

    case "toggleTask": {
      const fs = await Storage.getFocusState();
      if (fs.tasks[msg.taskIndex]) {
        fs.tasks[msg.taskIndex].done = !fs.tasks[msg.taskIndex].done;
      }
      await Storage.saveFocusState(fs);
      return fs;
    }

    case "getStreak":
      return await Storage.getStreak();

    case "getScore": {
      const usage = await Storage.getTodayUsage();
      return { score: usage.score, label: Scoring.getScoreLabel(usage.score) };
    }

    case "getInsights": {
      const today = await Storage.getTodayUsage();
      const week = await Storage.getLastNDays(7);
      return Insights.generate(today, week);
    }

    case "blockDomain": {
      const settings = await Storage.getSettings();
      const blockedList = settings.blockedDomains || [];
      const exists = blockedList.some(b => (typeof b === "string" ? b : b.domain) === msg.domain);
      if (!exists) {
        blockedList.push({ domain: msg.domain, enabled: true, addedAt: new Date().toISOString() });
        settings.blockedDomains = blockedList;
        await Storage.saveSettings(settings);
        await applyPersistentBlockRules();
      }
      return { success: true };
    }

    case "unblockDomain": {
      const s = await Storage.getSettings();
      const entry = (s.blockedDomains || []).find(d => (typeof d === "string" ? d : d.domain) === msg.domain);
      if (entry && typeof entry === "object" && entry.systemDefault) {
        return { success: false, error: "System-protected domain cannot be unblocked" };
      }
      if (entry && typeof entry === "object" && entry.locked && !msg.forceUnlock) {
        return { success: false, error: "Domain is locked" };
      }
      s.blockedDomains = (s.blockedDomains || []).filter((d) => {
        const dom = typeof d === "string" ? d : d.domain;
        return dom !== msg.domain;
      });
      await Storage.saveSettings(s);
      await applyPersistentBlockRules();
      return { success: true };
    }

    case "updateBlockedDomain": {
      const st = await Storage.getSettings();
      const list = st.blockedDomains || [];
      const idx = list.findIndex(b => (typeof b === "string" ? b : b.domain) === msg.domain);
      if (idx !== -1) {
        const entry = list[idx];
        if (typeof entry === "object" && entry.systemDefault) {
          return { success: false, error: "System-protected domain cannot be modified" };
        }
        if (typeof list[idx] === "string") {
          list[idx] = { domain: list[idx], enabled: msg.enabled !== undefined ? msg.enabled : true, addedAt: new Date().toISOString(), locked: false };
        } else {
          if (msg.enabled !== undefined) list[idx].enabled = msg.enabled;
          if (msg.locked !== undefined) list[idx].locked = msg.locked;
        }
        st.blockedDomains = list;
        await Storage.saveSettings(st);
        await applyPersistentBlockRules();
      }
      return { success: true };
    }

    case "bulkBlockDomains": {
      const sett = await Storage.getSettings();
      const bl = sett.blockedDomains || [];
      (msg.domains || []).forEach(d => {
        const exists = bl.some(b => (typeof b === "string" ? b : b.domain) === d);
        if (!exists) bl.push({ domain: d, enabled: true, addedAt: new Date().toISOString() });
      });
      sett.blockedDomains = bl;
      await Storage.saveSettings(sett);
      await applyPersistentBlockRules();
      return { success: true };
    }

    case "bulkUnblockDomains": {
      const se = await Storage.getSettings();
      const domainsToRemove = msg.domains || [];
      se.blockedDomains = (se.blockedDomains || []).filter(b => {
        const dom = typeof b === "string" ? b : b.domain;
        if (typeof b === "object" && b.systemDefault) return true;
        return !domainsToRemove.includes(dom);
      });
      await Storage.saveSettings(se);
      await applyPersistentBlockRules();
      return { success: true };
    }

    case "toggleAllBlockedDomains": {
      const toggleSettings = await Storage.getSettings();
      const enabled = msg.enabled;
      toggleSettings.blockedDomains = (toggleSettings.blockedDomains || []).map(b => {
        if (typeof b === "string") {
          return { domain: b, enabled, addedAt: new Date().toISOString() };
        }
        if (b.systemDefault) return b;
        return { ...b, enabled };
      });
      await Storage.saveSettings(toggleSettings);
      await applyPersistentBlockRules();
      return { success: true };
    }

    case "toggleStrictSafetyMode": {
      return { success: true };
    }

    case "quickBlockCategory": {
      const qSettings = await Storage.getSettings();
      const qBl = qSettings.blockedDomains || [];
      const defaults = Categories.getDistractionDefaults();
      const categoryDomains = defaults[msg.category] || [];
      categoryDomains.forEach(d => {
        const exists = qBl.some(b => (typeof b === "string" ? b : b.domain) === d);
        if (!exists) qBl.push({ domain: d, enabled: true, addedAt: new Date().toISOString() });
      });
      qSettings.blockedDomains = qBl;
      await Storage.saveSettings(qSettings);
      return { success: true, added: categoryDomains.length };
    }

    case "recordBypass": {
      const u = await Storage.getTodayUsage();
      u.blockBypasses = (u.blockBypasses || 0) + 1;
      u.score = Scoring.calculate(u);
      await Storage.saveTodayUsage(u);
      return { success: true };
    }

    case "checkUnlockRequirements": {
      const focus = await Storage.getFocusState();
      const settR = await Storage.getSettings();
      const reqs = settR.focusDefaults.unlockRequirements;
      const elapsed = focus.active ? Math.floor((Date.now() - focus.startTime) / 60000) : 0;
      const tasksDone = focus.tasks ? focus.tasks.filter((t) => t.done).length : 0;
      return {
        focusMinutes: elapsed,
        focusRequired: reqs.focusMinutes,
        focusMet: elapsed >= reqs.focusMinutes,
        tasksCompleted: tasksDone,
        tasksRequired: reqs.tasksRequired,
        tasksMet: tasksDone >= reqs.tasksRequired,
        interruptions: focus.interruptions || 0,
        maxInterruptions: reqs.maxInterruptions,
        interruptionsMet: (focus.interruptions || 0) < reqs.maxInterruptions,
        allMet: elapsed >= reqs.focusMinutes && tasksDone >= reqs.tasksRequired && (focus.interruptions || 0) < reqs.maxInterruptions,
      };
    }

    case "checkDomainBlocked": {
      const checkDomain = normalizeDomain(msg.domain || "");
      if (!checkDomain) return { blocked: false };

      if (isDangerousByKeyword(checkDomain)) return { blocked: true };

      const focusCheck = await Storage.getFocusState();
      if (focusCheck.active) {
        const allowed = focusCheck.allowedSites || [];
        if (allowed.length > 0) {
          const isAllowed = isDomainAllowed(checkDomain, allowed);
          if (isAllowed) return { blocked: false };
        }
      }

      const settings = await Storage.getSettings();
      const category = Categories.categorize(checkDomain, settings.categoryOverrides);
      if (Categories.isDistraction(category) || Categories.isDangerous(category)) {
        return { blocked: true };
      }

      const blockedDomains = settings.blockedDomains || [];
      for (const blocked of blockedDomains) {
        const blockedDomain = typeof blocked === "object" ? blocked.domain : blocked;
        const isEnabled = typeof blocked === "object" ? blocked.enabled !== false : true;
        if (isEnabled && (checkDomain === blockedDomain || checkDomain.endsWith("." + blockedDomain))) {
          return { blocked: true };
        }
      }

      return { blocked: false };
    }

    case "getBlockedDomains": {
      const settings = await Storage.getSettings();
      return settings.blockedDomains || [];
    }

    case "getFocusState":
      return await Storage.getFocusState();

    case "setFocusState": {
      await Storage.saveFocusState(msg.state);
      return { success: true };
    }

    case "getSettings":
      return await Storage.getSettings();

    default:
      return { success: false, error: "Unknown action" };
  }
}

// ─── Utility Functions ───
function getFocusedWindowId() {
  return new Promise((resolve) => {
    chrome.windows.getLastFocused((win) => {
      resolve(win ? win.id : null);
    });
  });
}

async function redirectToBlocked(tabId, domain, reason) {
  const blockedUrl = chrome.runtime.getURL(
    `blocked/blocked.html?domain=${encodeURIComponent(domain)}&reason=${encodeURIComponent(reason)}`
  );
  chrome.tabs.update(tabId, { url: blockedUrl });
}

// ─── Track blocked sites for context menu ───
chrome.tabs.onClicked.addListener(async (tab) => {
  if (!tab.url) return;
  const domain = extractDomain(tab.url);
  if (!domain) return;

  const settings = await Storage.getSettings();
  const blockedDomains = settings.blockedDomains || [];
  const isBlocked = blockedDomains.some(b => {
    const bd = typeof b === "object" ? b.domain : b;
    return bd === domain || domain.endsWith("." + bd);
  });

  if (isBlocked) {
    const blockEntry = blockedDomains.find(b => {
      const bd = typeof b === "object" ? b.domain : b;
      return bd === domain || domain.endsWith("." + bd);
    });
    if (blockEntry) {
      const action = {
        id: "unblock-site",
        title: "Unblock This Site",
        contexts: ["context_menu"]
      };
      chrome.contextMenus.create(action);
    }
  }
});