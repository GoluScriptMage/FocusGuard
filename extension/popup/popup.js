// popup/popup.js
document.addEventListener('DOMContentLoaded', async () => {
  const toggleBtn = document.getElementById('toggle-focus-btn');
  const startFocusBtn = document.getElementById('start-focus-btn');
  const blockCurrentBtn = document.getElementById('block-current-btn');
  const scoreValue = document.getElementById('score-value');
  const scoreLabel = document.getElementById('score-label');
  const statFocusTime = document.getElementById('stat-focus-time');
  const statBlocked = document.getElementById('stat-blocked');
  const statSessions = document.getElementById('stat-sessions');
  const blockedSitesList = document.getElementById('blocked-sites-list');
  const quickBlockBtns = document.querySelectorAll('.quick-block-btn');

  let focusState = null;
  let score = 0;

  async function refreshData() {
    try {
      const [focus, settings] = await Promise.all([
        Storage.getFocusState(),
        Storage.getSettings(),
      ]);

      focusState = focus;
      score = Scoring.calculate(Storage.getTodayUsage());

      if (focusState && focusState.active) {
        toggleBtn.classList.add('active');
        toggleBtn.querySelector('.toggle-label').textContent = 'Focus Active';
      } else {
        toggleBtn.classList.remove('active');
        toggleBtn.querySelector('.toggle-label').textContent = 'Focus';
      }

      statFocusTime.textContent = Math.round((focusState?.focusTime || 0) / 60) + 'm';
      statBlocked.textContent = (focusState?.blockedSites || []).length;
      statSessions.textContent = (focusState?.focusSessions || []).length;
    } catch (e) {
      console.log('[FocusGuard] Popup refresh error:', e);
    }
  }

  async function updateScore() {
    score = Scoring.calculate(Storage.getTodayUsage());
    scoreValue.textContent = score;
    scoreLabel.textContent = Scoring.getScoreLabel(score);

    if (score >= 90) {
      scoreValue.style.color = '#4ade80';
      scoreLabel.textContent = '⭐ Expert Focus';
    } else if (score >= 75) {
      scoreValue.style.color = '#4ade80';
      scoreLabel.textContent = '🟢 Great Focus';
    } else if (score >= 50) {
      scoreValue.style.color = '#fbbf24';
      scoreLabel.textContent = '🟡 Good Focus';
    } else if (score >= 25) {
      scoreValue.style.color = '#f87171';
      scoreLabel.textContent = '🔴 Poor Focus';
    } else {
      scoreValue.style.color = '#f38ba8';
      scoreLabel.textContent = '⚪ Low Focus';
    }
  }

  async function updateBlockedSites() {
    const blocked = await Storage.getSettings().blockedDomains || [];
    if (blocked.length === 0) {
      blockedSitesList.innerHTML = '<p class="empty-state">No sites blocked yet.</p>';
      return;
    }
    blockedSitesList.innerHTML = blocked.map(b => `
      <div class="blocked-list-item">
        <span class="domain">${b.domain}</span>
        <button class="remove-btn" onclick="removeBlockedSite('${b.domain}')">✕</button>
      </div>
    `).join('');
  }

  async function removeBlockedSite(domain) {
    const settings = await Storage.getSettings();
    settings.blockedDomains = settings.blockedDomains.filter(b => b.domain !== domain);
    await Storage.saveSettings(settings);
    await updateBlockedSites();
  }

  toggleBtn.addEventListener('click', async () => {
    const newState = !focusState.active;
    if (newState) {
      await Storage.setFocusState({
        active: true,
        startTime: Date.now(),
        duration: 0,
        remaining: 0,
        tasks: [],
        interruptions: 0,
        paused: false,
        blockedSites: [],
        allowedSites: [],
      });
      startFocusBtn.innerHTML = '<span class="btn-icon">⏸</span> Stop Focus Mode';
      startFocusBtn.classList.add('btn-primary');
    } else {
      await Storage.setFocusState({
        active: false, startTime: null, duration: 0, remaining: 0,
        tasks: [], interruptions: 0, paused: false,
        blockedSites: [], allowedSites: [],
      });
      startFocusBtn.innerHTML = '<span class="btn-icon">▶</span> Start Focus Mode';
      startFocusBtn.classList.remove('btn-primary');
    }
    await refreshData();
  });

  startFocusBtn.addEventListener('click', async () => {
    if (focusState && focusState.active) {
      await Storage.setFocusState({
        active: false, startTime: null, duration: 0, remaining: 0,
        tasks: [], interruptions: 0, paused: false,
        blockedSites: [], allowedSites: [],
      });
      startFocusBtn.innerHTML = '<span class="btn-icon">▶</span> Start Focus Mode';
      startFocusBtn.classList.remove('btn-primary');
      await refreshData();
    } else {
      const settings = await Storage.getSettings();
      await Storage.setFocusState({
        active: true,
        startTime: Date.now(),
        duration: settings.focusDefaults.duration,
        remaining: settings.focusDefaults.duration,
        tasks: [], interruptions: 0,
        paused: false,
        blockedSites: [],
        allowedSites: [],
      });
      startFocusBtn.innerHTML = '<span class="btn-icon">⏸</span> Stop Focus Mode';
      startFocusBtn.classList.add('btn-primary');
      await refreshData();
    }
  });

  blockCurrentBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url) {
      const domain = extractDomain(tab.url);
      if (domain) {
        const settings = await Storage.getSettings();
        const blockedDomains = settings.blockedDomains || [];
        if (!blockedDomains.some(b => b.domain === domain)) {
          blockedDomains.push({ domain, enabled: true, addedAt: new Date().toISOString() });
          settings.blockedDomains = blockedDomains;
          await Storage.saveSettings(settings);
          await updateBlockedSites();
        }
      }
    }
  });

  quickBlockBtns.forEach(btn => {
    btn.addEventListener('click', async () => {
      const category = btn.dataset.category;
      const settings = await Storage.getSettings();
      const blockedDomains = settings.blockedDomains || [];
      const defaults = DistractionDefaults[category] || [];

      defaults.forEach(domain => {
        if (!blockedDomains.some(b => b.domain === domain)) {
          blockedDomains.push({ domain, enabled: true, addedAt: new Date().toISOString() });
        }
      });

      settings.blockedDomains = blockedDomains;
      await Storage.saveSettings(settings);
      await updateBlockedSites();
    });
  });

  async function init() {
    await refreshData();
    await updateBlockedSites();
    await updateScore();
  }

  init();
});

async function extractDomain(url) {
  try {
    const u = new URL(url);
    if (u.protocol === "chrome:" || u.protocol === "chrome-extension:" || u.protocol === "about:" || u.protocol === "edge:") return null;
    return u.hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}