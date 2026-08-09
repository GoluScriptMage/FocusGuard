// dashboard/dashboard.js
document.addEventListener('DOMContentLoaded', async () => {
  const scoreCircle = document.getElementById('score-circle');
  const scoreDisplay = document.getElementById('score-display');
  const scoreLabel = document.getElementById('score-label');
  const focusTimeEl = document.getElementById('focus-time');
  const blockedCountEl = document.getElementById('blocked-count');
  const sessionsCountEl = document.getElementById('sessions-count');
  const distractionCountEl = document.getElementById('distraction-count');
  const sessionsList = document.getElementById('focus-sessions-list');
  const trendChart = document.getElementById('trend-chart');
  const categoryBars = document.querySelectorAll('.category-bar-fill');
  const categoryPcts = document.querySelectorAll('.category-pct');

  let score = 0;
  let focusTime = 0;
  let blockedCount = 0;
  let sessionsCount = 0;
  let distractionCount = 0;

  async function refreshData() {
    const [focusState, settings, todayUsage] = await Promise.all([
      Storage.getFocusState(),
      Storage.getSettings(),
      Storage.getTodayUsage(),
    ]);

    score = Scoring.calculate(todayUsage);
    focusTime = todayUsage.focusTime || 0;
    distractionCount = todayUsage.distractedTime || 0;
    blockedCount = (focusState?.blockedSites || []).length;
    sessionsCount = (focusState?.focusSessions || []).length;

    scoreDisplay.textContent = score;
    scoreLabel.textContent = Scoring.getScoreLabel(score);
    focusTimeEl.textContent = Math.round(focusTime / 60) + 'm';
    blockedCountEl.textContent = blockedCount;
    sessionsCountEl.textContent = sessionsCount;
    distractionCountEl.textContent = Math.round(distractionCount / 60) + 'm';

    // Update score circle
    const circumference = 2 * Math.PI * 50;
    const offset = circumference * (1 - score / 100);
    scoreCircle.setAttribute('stroke-dashoffset', offset);
    scoreDisplay.textContent = score;

    // Update score label
    if (score >= 90) {
      scoreLabel.textContent = '⭐ Expert Focus';
    } else if (score >= 75) {
      scoreLabel.textContent = '🟢 Great Focus';
    } else if (score >= 50) {
      scoreLabel.textContent = '🟡 Good Focus';
    } else if (score >= 25) {
      scoreLabel.textContent = '🔴 Poor Focus';
    } else {
      scoreLabel.textContent = '⚪ Low Focus';
    }

    // Update trend chart
    const weekData = await Storage.getLastNDays(7);
    const trend = Insights.getTrend(weekData);

    // Update bar chart with data
    const bars = trendChart.querySelectorAll('.chart-bar');
    const values = bars.map((bar, i) => {
      const label = bar.querySelector('.chart-label');
      const value = bar.querySelector('.chart-value');
      const pct = trend.changes ? (Math.abs(trend.trend) / (trend.avg || 1)) * 100 : 0;
      return { label, value, pct };
    });

    const chartValues = [
      (trend.latest || 0) * 2,
      (trend.latest || 0) * 2,
      (trend.latest || 0) * 2,
      (trend.latest || 0) * 2,
      (trend.latest || 0) * 2,
      (trend.latest || 0) * 2,
      (trend.latest || 0) * 2,
    ];

    // Simple bar chart with values
    const allValues = [
      Math.max(0, focusTime / 60 * 100),
      Math.max(0, focusTime / 60 * 100),
      Math.max(0, focusTime / 60 * 100),
      Math.max(0, focusTime / 60 * 100),
      Math.max(0, focusTime / 60 * 100),
      Math.max(0, focusTime / 60 * 100),
      Math.max(0, focusTime / 60 * 100),
    ];

    bars.forEach((bar, i) => {
      const pct = Math.min(100, allValues[i] || 0);
      bar.querySelector('.chart-bar-fill').style.width = pct + '%';
      bar.querySelector('.chart-value').textContent = allValues[i].toFixed(0);
    });

    // Update category bars
    const catData = {
      'Distraction': Math.round((todayUsage.distractedTime / (todayUsage.totalActive || 1)) * 100),
      'Productive': Math.round((todayUsage.focusTime / (todayUsage.totalActive || 1)) * 100),
      'Social': Math.round(15),
      'Entertainment': Math.round(20),
    };

    Object.entries(catData).forEach(([cat, pct], i) => {
      if (categoryBars[i]) {
        categoryBars[i].style.width = pct + '%';
        categoryPcts[i].textContent = pct + '%';
      }
    });

    // Update focus sessions
    const sessions = focusState?.focusSessions || [];
    sessionsList.innerHTML = sessions.length === 0
      ? '<p class="empty-state">No focus sessions yet.</p>'
      : sessions.map(s => `
        <div class="session-item">
          <span class="session-time">${s.start}</span>
          <span class="session-duration">${s.duration} min</span>
          <span class="session-status completed">${s.status}</span>
        </div>
      `).join('');
  }

  refreshData();
});