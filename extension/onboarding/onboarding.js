// onboarding/onboarding.js
document.addEventListener('DOMContentLoaded', () => {
  const nextBtn = document.getElementById('onboarding-next');
  const skipBtn = document.getElementById('onboarding-skip');
  const steps = document.querySelectorAll('.step');
  const stepNumbers = document.querySelectorAll('.step-number');
  let currentStep = 0;

  function showStep(index) {
    steps.forEach((step, i) => {
      step.classList.toggle('active', i === index);
    });
    stepNumbers.forEach((num, i) => {
      num.style.opacity = i <= index ? '1' : '0.3';
    });
  }

  nextBtn.addEventListener('click', () => {
    if (currentStep < steps.length - 1) {
      currentStep++;
      showStep(currentStep);
    }
  });

  skipBtn.addEventListener('click', () => {
    skipBtn.style.display = 'none';
    nextBtn.style.display = 'none';
    currentStep = steps.length - 1;
    showStep(currentStep);
  });

  // Skip on any step
  steps.forEach((step, idx) => {
    if (idx === 0) {
      // First step is the intro, auto-advance
      setTimeout(() => {
        currentStep = 1;
        showStep(1);
        nextBtn.style.display = 'none';
        skipBtn.style.display = 'none';
      }, 3000);
    }
  });

  // Initialize
  showStep(0);
});