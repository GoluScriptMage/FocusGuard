// utils/achievements.js — Achievement system for FocusGuard

const Achievements = {
  achievementCount: 0,
  unlockedAchievements: [],

  // Check and grant achievements based on usage
  checkForAchievements(usage, todayKey) {
    const newAchievements = [];

    // Focus streak 30 minutes
    if (usage.focusTime >= 30 && !this.unlockedAchievements.includes("focus_30m")) {
      newAchievements.push("focus_30m");
    }

    // Focus streak 60 minutes
    if (usage.focusTime >= 60 && !this.unlockedAchievements.includes("focus_60m")) {
      newAchievements.push("focus_60m");
    }

    // Focus streak 120 minutes
    if (usage.focusTime >= 120 && !this.unlockedAchievements.includes("focus_120m")) {
      newAchievements.push("focus_120m");
    }

    // Daily focus time
    if (usage.focusTime >= 120 && !this.unlockedAchievements.includes("daily_2h")) {
      newAchievements.push("daily_2h");
    }

    // First week of tracking
    if (todayKey && todayKey.length === 7 && !this.unlockedAchievements.includes("first_week")) {
      newAchievements.push("first_week");
    }

    // Distraction loop detected
    if ((usage.distractionLoops || []).length > 0 && !this.unlockedAchievements.includes("distraction_detected")) {
      newAchievements.push("distraction_detected");
    }

    // Blocked 10 sites
    if ((usage.domains || {}).size >= 10 && !this.unlockedAchievements.includes("broadcaster")) {
      newAchievements.push("broadcaster");
    }

    // No distractions for 1 hour
    if (usage.distractedTime >= 60 && !this.unlockedAchievements.includes("zen_mode")) {
      newAchievements.push("zen_mode");
    }

    // Save achievements
    this.unlockedAchievements = [...new Set([...this.unlockedAchievements, ...newAchievements])];
    this.achievementCount = this.unlockedAchievements.length;

    if (newAchievements.length > 0) {
      this.save();
    }

    return newAchievements;
  },

  async save() {
    try {
      await chrome.storage.local.set({
        focusguard_achievements: {
          unlocked: this.unlockedAchievements,
          count: this.achievementCount,
          timestamp: Date.now(),
        },
      });
    } catch (e) {
      console.log("[FocusGuard] Achievement save error:", e);
    }
  },

  async load() {
    try {
      const data = await Storage.get("focusguard_achievements");
      if (data) {
        this.unlockedAchievements = data.unlocked || [];
        this.achievementCount = data.count || 0;
      }
    } catch (e) {
      console.log("[FocusGuard] Achievement load error:", e);
    }
  },

  isUnlocked(achievementId) {
    return this.unlockedAchievements.includes(achievementId);
  },
};