// blocked/blocked.js
(function() {
  const urlParams = new URLSearchParams(window.location.search);
  const domain = urlParams.get('domain') || 'Unknown';
  const reason = urlParams.get('reason') || '';

  const domainEl = document.getElementById('blocked-domain');
  const reasonEl = document.querySelector('.blocked-reason');

  if (domainEl) domainEl.textContent = domain;
  if (reasonEl) reasonEl.textContent = reason;

  // Hide the overlay after 10 seconds
  setTimeout(() => {
    const overlay = document.querySelector('.blocked-overlay');
    if (overlay) {
      overlay.style.opacity = '0';
      overlay.style.transition = 'opacity 0.5s ease';
      setTimeout(() => {
        overlay.style.display = 'none';
      }, 500);
    }
  }, 10000);
})();