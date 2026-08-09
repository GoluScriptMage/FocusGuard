// utils/storage.js — Chrome Storage abstraction for FocusGuard

const STORAGE_KEYS = {
  FOCUSGUARD_ENABLED: "focusguard_enabled",
  FOCUS_STATE: "focusguard_focus_state",
  FOCUS_BREAK: "focusguard_break",
  POMODORO_COUNT: "focusguard_pomodoro_count",
  WIND_DOWN_PHASE: "focusguard_winddown_phase",
  TREND_DATA: "focusguard_trend",
  DAILY_USAGE: "focusguard_daily_usage",
  DAILY_LIMITS: "focusguard_daily_limits",
  BLOCKED_DOMAINS: "focusguard_blocked_domains",
  ALLOWED_SITES: "focusguard_allowed_sites",
  SCHEDULED_BLOCKS: "focusguard_scheduled_blocks",
  CATALOG: "focusguard_catalog",
  NOTIFICATIONS: "focusguard_notifications",
  SESSION: "focusguard_session",
  STREAK: "focusguard_streak",
  SCORE: "focusguard_score",
  DAILY_LIMIT_NOTIFIED: "focusguard_daily_limit_notified",
  ONBOARDED: "focusguard_onboarded",
  BLOCK_BYPASSES: "focusguard_block_bypasses",
  SETTINGS: "focusguard_settings",
  RECENT_DOMAINS: "focusguard_recent_domains",
  RECENT_DOMAINS_TEN_MIN: "focusguard_recent_domains_ten_min",
};

const STORAGE_PREFIX = "focusguard_";

const Storage = {
  async get(key) {
    try {
      return await chrome.storage.local.get(key);
    } catch (e) {
      console.log("[FocusGuard] Storage.get error:", e);
      return null;
    }
  },

  async set(key, value) {
    try {
      return await chrome.storage.local.set({ [key]: value });
    } catch (e) {
      console.log("[FocusGuard] Storage.set error:", e);
    }
  },

  async getSettings() {
    return await Storage.get(STORAGE_KEYS.SETTINGS) || {
      blockedDomains: [],
      allowedSites: [],
      scheduledBlocks: [],
      windDown: { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], startTime: "06:00", endTime: "23:00", leadTime: 60 },
      focusDefaults: { duration: 60, tasks: [] },
      categoryOverrides: {},
      dailyLimits: {},
      strictSafetyMode: true,
      notifications: {
        focusComplete: true,
        dailyLimit: true,
        distractionLoop: true,
      },
    };
  },

  async saveSettings(settings) {
    return await Storage.set(STORAGE_KEYS.SETTINGS, settings);
  },

  async getFocusState() {
    return await Storage.get(STORAGE_KEYS.FOCUS_STATE) || {
      active: false, startTime: null, duration: 0, remaining: 0,
      tasks: [], interruptions: 0, paused: false,
      blockedSites: [], allowedSites: [],
    };
  },

  async saveFocusState(state) {
    return await Storage.set(STORAGE_KEYS.FOCUS_STATE, state);
  },

  async getTodayUsage() {
    return await Storage.get(STORAGE_KEYS.DAILY_USAGE) || {
      domains: {},
      focusTime: 0,
      distractedTime: 0,
      neutralTime: 0,
      totalActive: 0,
      focusSessions: [],
      distractionLoops: [],
      hourlyActivity: {},
      categoryTransitions: {},
      score: 0,
      blockBypasses: 0,
      dailyLimitNotified: {},
      streak: 0,
    };
  },

  async saveTodayUsage(usage) {
    return await Storage.set(STORAGE_KEYS.DAILY_USAGE, usage);
  },

  async getStreak() {
    return await Storage.get(STORAGE_KEYS.STREAK) || 0;
  },

  async updateStreak() {
    const usage = await Storage.getTodayUsage();
    const today = new Date().toDateString();
    const previousStreak = await Storage.get(STORAGE_KEYS.STREAK) || 0;

    const currentDay = new Date().getDay();

    // Check if we have a streak
    // (simplified: just track day of week)
    const currentScore = usage.score || 0;

    // Save updated usage
    await Storage.saveTodayUsage(usage);

    return currentScore;
  },

  async getTodayKey() {
    return new Date().toISOString().split("T")[0];
  },

  async getLastNDays(n) {
    return await Storage.get(STORAGE_KEYS.TREND_DATA) || [];
  },

  async saveTrend(data) {
    return await Storage.set(STORAGE_KEYS.TREND_DATA, data);
  },

  async getPresets() {
    return await Storage.get(STORAGE_KEYS.PRESET) || {};
  },

  async savePresets(presets) {
    return await Storage.set(STORAGE_KEYS.PRESET, presets);
  },

  async setActivePreset(presetKey) {
    return await Storage.set(STORAGE_KEYS.ACTIVE_PRESET, presetKey);
  },

  async get("key") {
    return await Storage.get(key);
  },

  async set(key, value) {
    return await Storage.set(key, value);
  },

  async loadSettings() {
    return await Storage.getSettings();
  },
};