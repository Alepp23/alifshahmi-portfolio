(() => {
  "use strict";
  const intro = document.getElementById("intro");
  const detail = document.getElementById("about");
  const portrait = intro.querySelector(".about-left").cloneNode(true);
  portrait.querySelector(".about-exclusion")?.remove();
  detail.querySelector(".about-detail-portrait").append(portrait);
  const video = detail.querySelector("video");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let previous = "#intro";
  let scrollPosition = 0;
  let pending = false;
  let closeTimer;

  function openAbout() {
    clearTimeout(closeTimer);
    if (detail.open) return;
    scrollPosition = scrollY;
    detail.showModal();
    document.body.classList.add("about-open");
    requestAnimationFrame(() => detail.classList.add("is-open"));
    video.muted = true;
    video.play().catch(() => {});
  }
  function closeAbout(destination) {
    if (!detail.open) return;
    detail.classList.remove("is-open");
    closeTimer = setTimeout(() => {
      detail.close();
      document.body.classList.remove("about-open");
      video.pause();
      const target = destination || previous;
      history.replaceState(null,"",target);
      if (destination) document.querySelector(destination)?.scrollIntoView({behavior:"smooth"});
      else scrollTo({top:scrollPosition,behavior:"instant"});
    },reduced.matches ? 0 : 650);
  }
  document.querySelectorAll('a[href="#about"]').forEach(link => link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    previous = location.hash && location.hash !== "#about" ? location.hash : "#intro";
    history.pushState(null,"","#about");
    openAbout();
  }));
  detail.querySelectorAll("[data-about-back]").forEach(button => button.addEventListener("click", () => closeAbout()));
  detail.querySelectorAll("[data-about-close]").forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    closeAbout(link.hash);
  }));
  detail.addEventListener("cancel", event => {event.preventDefault();closeAbout();});
  addEventListener("hashchange", () => {
    if (location.hash === "#about") openAbout();
    else if (detail.open) closeAbout(location.hash);
  });
  detail.querySelector("[data-about-preview]").addEventListener("click", () => {
    video.pause();
    document.dispatchEvent(new CustomEvent("portfolio:preview",{detail:{video,title:"Alif — Portfolio Introduction"}}));
  });
  document.querySelector(".screening").addEventListener("close", () => {
    if (detail.open) video.play().catch(() => {});
  });

  function paint() {
    pending = false;
    const box = intro.getBoundingClientRect();
    const progress = reduced.matches ? 1 : Math.max(0,Math.min(1,(innerHeight-box.top)/(innerHeight*.85),box.bottom/(innerHeight*.6)));
    intro.style.setProperty("--about-progress",1-(1-progress)**3);
    intro.style.setProperty("--about-content",Math.max(0,(progress-.15)/.85));
    document.body.classList.toggle("about-active",box.top <= 60 && box.bottom > 60);
  }
  function schedule() {
    if (!pending) {pending=true;requestAnimationFrame(paint);}
  }
  addEventListener("scroll",schedule,{passive:true});
  addEventListener("resize",schedule);
  reduced.addEventListener("change",schedule);
  if (location.hash === "#about") openAbout();
  paint();
})();
