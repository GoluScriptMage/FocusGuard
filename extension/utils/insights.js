// utils/insights.js — Behavioral insight generator

const Insights = {
  generate(todayData, weekData) {
    const insights = {
      daily: {},
      weekly: {},
      category: {},
      patterns: [],
      recommendations: [],
    };

    // ─── Daily Insights ───
    if (todayData && todayData.domains) {
      const domainStats = Object.entries(todayData.domains).map(([domain, stats]) => ({
        domain,
        time: stats.time,
        category: stats.category,
        visits: stats.visits,
        firstSeen: stats.firstSeen,
        lastSeen: stats.lastSeen,
      }));

      const productiveCount = domainStats.filter(d => d.category === "Productive").length;
      const distractionCount = domainStats.filter(d => d.category === "Distraction" || d.category === "Entertainment").length;
      const blockedCount = domainStats.filter(d => d.category === "Distraction" || d.category === "Dangerous").length;

      insights.daily = {
        totalActive: todayData.totalActive || 0,
        totalFocus: todayData.focusTime || 0,
        totalDistracted: todayData.distractedTime || 0,
        focusPercent: Scoring.calculatePercentages(todayData),
        domainCount: domainStats.length,
        topDomains: domainStats.sort((a, b) => b.time - a.time).slice(0, 5),
        productiveCount,
        distractionCount,
        blockedCount,
        score: todayData.score || 0,
        distractionLoops: todayData.distractionLoops || [],
        focusSessions: todayData.focusSessions || [],
      };
    }

    // ─── Weekly Insights ───
    if (weekData && weekData.length > 0) {
      const weeklyScore = Scoring.calculateWeekly(weekData);
      const weeklyPercentages = Scoring.calculatePercentages({
        totalActive: weekData.reduce((s, d) => s + d.totalActive, 0),
        focusTime: weekData.reduce((s, d) => s + d.focusTime, 0),
        distractedTime: weekData.reduce((s, d) => s + d.distractedTime, 0),
      });

      insights.weekly = {
        score: weeklyScore,
        scoreLabel: Scoring.getScoreLabel(weeklyScore),
        totalActive: weekData.reduce((s, d) => s + d.totalActive, 0),
        totalFocus: weekData.reduce((s, d) => s + d.focusTime, 0),
        totalDistracted: weekData.reduce((s, d) => s + d.distractedTime, 0),
        weeklyPercentages,
        trend: this.getTrend(weekData),
        categoryBreakdown: this.getCategoryBreakdown(weekData),
        dailyTrend: this.getDailyTrend(weekData),
      };
    }

    // ─── Category Breakdown ───
    if (todayData && todayData.focusSessions) {
      const categoryBreakdown = {};
      todayData.focusSessions.forEach(session => {
        const cat = session.category || "Unknown";
        if (!categoryBreakdown[cat]) categoryBreakdown[cat] = 0;
        categoryBreakdown[cat]++;
      });
      insights.category = categoryBreakdown;
    }

    // ─── Patterns ───
    if (todayData && todayData.domains) {
      const domainEntries = Object.entries(todayData.domains);
      const topDomains = domainEntries.sort((a, b) => b[1].time - a[1].time);

      insights.patterns = {
        topDomains: topDomains.slice(0, 5),
        distractionLoops: todayData.distractionLoops || [],
        mostFrequentCategory: this.getMostFrequentCategory(todayData.domains),
        timeOfDay: this.getTimeOfDay(todayData),
      };
    }

    // ─── Recommendations ───
    insights.recommendations = this.generateRecommendations(insights, todayData, weekData);

    return insights;
  },

  getTrend(weekData) {
    const scores = weekData.map(d => d.score);
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const trend = scores.length > 1 ? scores[scores.length - 1] - scores[0] : 0;

    return {
      avg,
      latest: scores[scores.length - 1] || 0,
      trend,
      changePercent: (trend / (avg || 1)) * 100,
    };
  },

  getCategoryBreakdown(weekData) {
    const breakdown = {};
    weekData.forEach(d => {
      d.focusSessions.forEach(session => {
        const cat = session.category || "Unknown";
        breakdown[cat] = (breakdown[cat] || 0) + 1;
      });
    });
    return breakdown;
  },

  getDailyTrend(weekData) {
    const dailyScores = weekData.map(d => d.score);
    return {
      scores: dailyScores,
      avg: dailyScores.reduce((a, b) => a + b, 0) / dailyScores.length,
      highest: Math.max(...dailyScores),
      lowest: Math.min(...dailyScores),
    };
  },

  getMostFrequentCategory(domains) {
    const categories = {};
    Object.values(domains).forEach(d => {
      if (d.category) {
        categories[d.category] = (categories[d.category] || 0) + 1;
      }
    });
    const sorted = Object.entries(categories).sort((a, b) => b[1] - a[1]);
    return sorted.length > 0 ? sorted[0][0] : "Other";
  },

  getTimeOfDay(dailyData) {
    const hourScores = {};
    dailyData.focusSessions.forEach(session => {
      const time = new Date(session.start);
      const hour = time.getHours();
      hourScores[hour] = (hourScores[hour] || 0) + session.duration;
    });
    return hourScores;
  },

  generateRecommendations(insights, todayData, weekData) {
    const recs = [];

    // Check for distraction loops
    const loops = (todayData.distractionLoops || []).filter(l => l.severity === "high");
    if (loops.length > 0) {
      recs.push({
        type: "warning",
        message: `${loops.length} high-severity distraction loops detected. Consider reducing distracting site visits.`,
        priority: "high",
      });
    }

    // Check focus time
    const focusPercent = insights.daily.focusPercent?.focusPercent || 0;
    if (focusPercent < 40) {
      recs.push({
        type: "low",
        message: `Only ${focusPercent}% of your time was focus time. Try blocking distracting sites during focus sessions.`,
        priority: "medium",
      });
    }

    // Check score
    const score = insights.daily.score || 0;
    if (score < 30) {
      recs.push({
        type: "low",
        message: `Your productivity score is low (${score}). Try focusing on productive sites and blocking distractions.`,
        priority: "medium",
      });
    } else if (score < 70) {
      recs.push({
        type: "medium",
        message: `Your productivity score is moderate (${score}). Try to focus more on productive sites and set up focus sessions.`,
        priority: "medium",
      });
    }

    // Check weekly trend
    const weeklyTrend = insights.weekly?.trend;
    if (weeklyTrend && weeklyTrend.trend < -10) {
      recs.push({
        type: "warning",
        message: `Weekly focus trend is declining. Consider setting up daily focus sessions and blocking distractions.`,
        priority: "medium",
      });
    }

    // Check for unblocked distraction domains
    const distractions = ["youtube", "facebook", "tiktok", "reddit", "linkedin", "twitter"];
    distractions.forEach(domain => {
      if (todayData.domains && todayData.domains[domain]) {
        const domainTime = todayData.domains[domain].time;
        if (domainTime > 10) {
          recs.push({
            type: "info",
            message: `Spent ${domainTime.toFixed(1)} minutes on ${domain}. Consider blocking this site during focus time.`,
            priority: "low",
          });
        }
      }
    });

    return recs;
  },
};