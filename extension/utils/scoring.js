// utils/scoring.js — Productivity score calculator

// Calculate productivity score based on focus time, session consistency, and behavioral patterns

const Scoring = {
  calculate(usage) {
    const { totalActive, focusTime, distractedTime, neutralTime, domains, focusSessions, blockBypasses } = usage;

    // Base score: proportion of active time that was focus time
    const baseScore = totalActive > 0
      ? (focusTime / totalActive) * 100
      : 0;

    // Session consistency bonus: bonus for having focused sessions
    const sessionConsistency = focusSessions.length > 0
      ? Math.min(focusSessions.length * 10, 30)
      : 0;

    // Bypass penalty: reducing score for bypasses
    const bypassPenalty = blockBypasses * 2;

    // Average domain time
    const domainScores = Object.values(domains).map(d => d.time);
    const avgDomainTime = domainScores.length > 0
      ? domainScores.reduce((a, b) => a + b, 0) / domainScores.length
      : 0;

    // Distraction penalty
    const distractionPenalty = distractedTime * 0.5;

    // Score calculation
    const score = Math.max(0, Math.round(
      baseScore + sessionConsistency - distractionPenalty - bypassPenalty
    ));

    // Clamp to 0-100
    return Math.min(100, Math.max(0, score));
  },

  getScoreLabel(score) {
    if (score >= 90) return "⭐ Expert Focus";
    if (score >= 75) return "🟢 Great Focus";
    if (score >= 50) return "🟡 Good Focus";
    if (score >= 25) return "🔴 Poor Focus";
    return "⚪ Low Focus";
  },

  // Calculate weekly score
  calculateWeekly(weekData) {
    const totalScore = weekData.reduce((sum, d) => sum + d.score, 0);
    return weekData.length > 0 ? Math.round(totalScore / weekData.length) : 0;
  },

  // Calculate productivity percentage
  calculatePercentages(usage) {
    const { totalActive, focusTime, distractedTime } = usage;
    const total = totalActive || 1;
    return {
      focusPercent: Math.round((focusTime / total) * 100),
      distractedPercent: Math.round((distractedTime / total) * 100),
      neutralPercent: Math.round(((total - focusTime - distractedTime) / total) * 100),
    };
  },
};