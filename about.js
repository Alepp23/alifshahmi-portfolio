(() => {
  'use strict';
  const about = document.getElementById('about');
  const left = about.querySelector('.about-left');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let pending = false;
  const clamp = value => Math.max(0, Math.min(1, value));

  function paint() {
    pending = false;
    const box = about.getBoundingClientRect();
    const entry = clamp((innerHeight - box.top) / (innerHeight * .85));
    // Keep the narrow-screen copy readable until its final lines leave the viewport.
    const exitDistance = innerWidth <= 700 ? 180 : innerHeight * .85;
    const exit = clamp(box.bottom / exitDistance);
    const progress = reduced.matches ? 1 : Math.min(entry, exit);
    const eased = 1 - Math.pow(1 - progress, 3);
    const content = clamp((progress - .2) / .8);
    about.style.setProperty('--about-progress', eased.toFixed(4));
    about.style.setProperty('--about-content', content.toFixed(4));
    document.body.classList.toggle('about-active', box.top <= 60 && box.bottom > 60);
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(paint);
  }

  left.addEventListener('pointermove', event => {
    const box = left.getBoundingClientRect();
    left.style.setProperty('--pointer-x', `${event.clientX - box.left}px`);
    left.style.setProperty('--pointer-y', `${event.clientY - box.top}px`);
  }, { passive: true });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  reduced.addEventListener('change', schedule);
  // Resolve deep links after all media dimensions are established.
  window.addEventListener('load', () => {
    if (location.hash === '#about') about.scrollIntoView({ behavior: 'instant' });
    schedule();
  });
  paint();
})();
