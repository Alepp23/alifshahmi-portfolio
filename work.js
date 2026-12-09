(() => {
  "use strict";

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const screening = document.querySelector(".screening");
  const enlarged = screening.querySelector("video");
  const previewTitle = screening.querySelector("h2");
  const previewImage = screening.querySelector(".screening-image");
  const previewBook = screening.querySelector(".screening-book");
  const pageSurface = previewBook.querySelector(".reader-page");
  const pageCurl = pageSurface.querySelector("canvas");
  const bookPage = previewBook.querySelector("img");
  const pageCount = previewBook.querySelector("output");
  const [previousPage,nextPage] = previewBook.querySelectorAll("button");
  const previewLink = screening.querySelector(".preview-external");
  const hero = document.querySelector(".home");
  const typographySection = document.querySelector(".typography");
  const motionSection = document.querySelector(".motion-graphics");
  const clothingSection = document.querySelector(".clothing-design");
  const websiteSection = document.querySelector(".website-design");
  const bookSection = document.querySelector(".book-design");
  const footer = document.getElementById("footer");
  const footerScreen = footer.querySelector(".footer-screen");
  const guides = document.querySelector(".work-guides");
  const disciplineNav = document.querySelector(".disciplines");
  const disciplines = [...disciplineNav.querySelectorAll("li")].map(item => ({ item, link: item.querySelector("a") }));
  const narrow = matchMedia("(max-width: 700px)");
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const mix = (a, b, fraction) => a + (b - a) * fraction;
  const ease = progress => progress * progress * (3 - 2 * progress);

  // Three resting states from the 1920 × 1080 Figma frames, in scroll order.
  const typeFrames = [
    { left: 27, top: 361, previous: -42, next: 784 },
    { left: 25, top: 360, previous: -42, next: 784 },
    { left: 27, top: 361, previous: -14, next: 762 }
  ];
  const motionFrames = [
    { center: 562, left: -240, right: 1305 },
    { center: 563, left: -179, right: 1305 },
    { center: 562, left: -179, right: 1317 }
  ];
  const compactRows = [481, 510.5, 540, 569.5, 599];
  const extendedRows = [161, 319.64, 512.84, 707.07, 904.35];

  const carousels = [...document.querySelectorAll("[data-carousel]")].map(section => {
    const screen = section.querySelector(".work-screen");
    const track = screen.querySelector(".carousel");
    const cards = [...track.querySelectorAll("[data-slide]")];
    const vertical = section.dataset.carousel === "vertical";
    const nav = document.createElement("div");
    nav.className = "work-arrows";
    const arrows = [-1,1].map(direction => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = direction < 0 ? "←" : "→";
      button.setAttribute("aria-label", direction < 0 ? "Previous project" : "Next project");
      nav.append(button);
      return button;
    });
    screen.append(nav);
    return { section, screen, track, cards, vertical, arrows, position: 0, active: 0,
      website: section === websiteSection, captions: [...screen.querySelectorAll("[data-caption]")] };
  });

  let frame = 0;
  let lastFrame = 0;
  let playing = null;
  let expandedFrom = null;
  let expandedPosition = 0;
  let reading = null;
  let pageGesture = null;
  let swipe = null;
  let skipClickUntil = 0;

  function cardPlacement(vertical, slot, index) {
    const offset = slot - index;
    if (vertical) {
      const state = typeFrames[index];
      if (!offset) return [state.left, state.top, 6, 33];
      const y = offset < 0 ? state.previous + 404 * (offset + 1) : state.next + 404 * (offset - 1);
      return [-72, y, 6, 33 + (offset < 0 ? 28 : 53) * offset];
    }

    const state = motionFrames[index];
    const x = offset === 0 ? state.center : offset > 0
      ? state.left - 742 * (offset - 1)
      : state.right + 742 * (-offset - 1);
    return [x, 361, 6 - 59 * offset, 33];
  }

  function paintSectionTransition() {
    const height = innerHeight;
    const heroBottom = document.getElementById("intro").getBoundingClientRect().bottom;
    const motionTop = motionSection.getBoundingClientRect().top;
    const clothingBox = clothingSection.getBoundingClientRect();
    const clothingTop = clothingBox.top;
    const websiteTop = websiteSection.getBoundingClientRect().top;
    const bookBox = bookSection.getBoundingClientRect();
    const footerBox = footer.getBoundingClientRect();
    const footerEntry = clamp(1-footerBox.top/height,0,1);
    const footerMorph = reduced.matches ? Math.round(footerEntry) : ease(footerEntry);
    const footerProgress = clamp(-footerBox.top/Math.max(1,footerBox.height-height),0,1);
    const footerEase = reduced.matches ? Math.round(footerProgress) : ease(footerProgress);
    footerScreen.style.setProperty("--footer-gradient-height",mix(30.5556,68.9815,footerEase)+"%");
    footerScreen.style.setProperty("--footer-contact-opacity",ease(clamp((footerProgress-.15)/.5,0,1)));
    footerScreen.toggleAttribute("data-end",footerProgress>.78);
    document.body.classList.toggle("footer-active",footerBox.top<=1);
    const expand = clamp(1 - heroBottom / height, 0, 1);
    const shift = clamp(1 - motionTop / height, 0, 1);
    const clothingEntry = clamp(1 - clothingTop / height, 0, 1);
    const expansion = reduced.matches ? Math.round(expand) : ease(expand);
    const gridMotion = reduced.matches ? Math.round(shift) : ease(shift);
    const entryOpacity = reduced.matches ? expansion : ease(Math.min(1, expand * 2));
    typographySection.toggleAttribute("data-entered", entryOpacity > 0);
    typographySection.style.setProperty("--entry-opacity", entryOpacity);
    // Carry the same horizontal rules into the clothing frame while the columns retract.
    const clothingMorph = reduced.matches ? Math.round(clothingEntry)
      : clothingEntry ** 3 * (clothingEntry * (6 * clothingEntry - 15) + 10);
    const websiteEntry = clamp(1 - websiteTop / height, 0, 1);
    const clothingTravel = Math.min(0,clothingTop + websiteEntry * height) / height * 100;
    const bookEntry = clamp(1 - bookBox.top / height, 0, 1);
    const websiteMorph = reduced.matches ? Math.round(websiteEntry) : ease(websiteEntry);
    const bookMorph = reduced.matches ? Math.round(bookEntry) : ease(bookEntry);
    const top = mix(narrow.matches ? 53 : 32.037,clothingBox.height / height * 10,clothingMorph) + clothingTravel;
    const bottom = mix(68.056,clothingBox.height / height * 92,clothingMorph) + clothingTravel;
    const websiteUpper = narrow.matches ? 30 : 32.037;
    const bookTravel = Math.min(0,bookBox.top+footerEntry*height) / height * 100;
    const vertical = mix(mix(1 - clothingMorph,websiteMorph,websiteMorph) * (1 - bookMorph),1,footerMorph);
    const frameWeight = Math.max(clothingMorph * (1 - websiteMorph),bookMorph);
    guides.style.setProperty("--guide-opacity", expansion);
    const guideTop = mix(mix(top,websiteUpper,websiteMorph),bookBox.height / height * 14 + bookTravel,bookMorph);
    const guideBottom = mix(mix(bottom,68.056,websiteMorph),bookBox.height / height * 89 + bookTravel,bookMorph);
    guides.style.setProperty("--guide-top",mix(guideTop,39.7222,footerMorph)+"%");
    guides.style.setProperty("--guide-bottom",guideBottom+"%");
    guides.style.setProperty("--guide-inset", (2 * frameWeight) + "%");
    guides.style.setProperty("--guide-vertical-height", (100 * vertical) + "%");
    guides.style.setProperty("--guide-vertical-opacity", vertical);
    guides.style.setProperty("--guide-stroke", mix(Math.max(.5,innerWidth / 1920),.5,frameWeight).toFixed(4) + "px");
    guides.style.setProperty("--guide-secondary-opacity",(narrow.matches ? Math.max(clothingMorph,bookMorph) : 1)*(1-footerMorph));
    guides.style.setProperty("--guide-left",mix(mix(-120,538,gridMotion),738.5,footerMorph)/19.2+"%");
    guides.style.setProperty("--guide-right",mix(mix(752,1285,gridMotion),2100,footerMorph)/19.2+"%");
    const menuExpansion = expansion*(1-footerMorph);
    disciplineNav.style.setProperty("--rail-right",mix(2.65625,1.71875,menuExpansion)+"%");
    disciplineNav.style.setProperty("--menu-blur","calc("+(5*menuExpansion)+" * var(--unit))");

    const selected = bookEntry >= .5 ? "#book-design" : websiteEntry >= .5 ? "#website-design"
      : clothingEntry >= .5 ? "#clothing-design" : shift >= .5 ? "#motion-graphics" : "#typography";
    disciplines.forEach(({ item, link }, index) => {
      const compact = narrow.matches
        ? height * .94 - (disciplines.length - index) * 17
        : compactRows[index] * height / 1080;
      const y = mix(compact, extendedRows[index] * height / 1080, menuExpansion);
      const overWork = y + item.offsetHeight * .5 > heroBottom;
      item.style.setProperty("--rail-y", y.toFixed(2) + "px");
      item.toggleAttribute("data-work", overWork);
      if (overWork && !footerEntry && link.hash === selected) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  function paint(carousel) {
    const { position, vertical, cards, captions } = carousel;
    const nearest = Math.round(position);
    const left = Math.floor(position);
    const right = Math.min(left + 1, carousel.cards.length - 1);
    const fraction = position - left;

    for (const [slot, card] of cards.entries()) {
      const a = cardPlacement(vertical, slot, left);
      const b = cardPlacement(vertical, slot, right);
      const [x, y, phoneX, phoneY] = a.map((value, i) => mix(value, b[i], fraction));
      const distance = Math.abs(slot - position);
      const inFocus = slot === nearest;
      const visible = distance < 1.7;
      const blur = vertical ? 8.75 : slot === 0 ? 15.5 : 17.5;
      card.style.setProperty("--slide-x", (x / 19.2).toFixed(4) + "%");
      card.style.setProperty("--slide-y", (y / 10.8).toFixed(4) + "%");
      card.style.setProperty("--mobile-x", phoneX.toFixed(3) + "%");
      card.style.setProperty("--mobile-y", (carousel.website ? 33 : phoneY).toFixed(3) + "%");
      card.style.setProperty("--slide-blur", "calc(" + (blur * Math.min(1, distance)).toFixed(2) + " * var(--unit))");
      card.style.setProperty("--slide-opacity", clamp((1.7 - distance) / .7, 0, 1).toFixed(3));
      card.style.setProperty("--shadow", (.25 * Math.max(0, 1 - distance)).toFixed(3));
      card.toggleAttribute("data-active", inFocus);
      card.toggleAttribute("data-visible", visible);
      card.tabIndex = visible ? 0 : -1;
      card.setAttribute("aria-hidden", String(!visible));
    }

    for (const caption of captions) {
      const distance = Math.abs(Number(caption.dataset.caption) - position);
      const active = Number(caption.dataset.caption) === nearest;
      caption.toggleAttribute("data-active", active);
      caption.inert = !active;
      caption.setAttribute("aria-hidden", String(!active));
      caption.style.setProperty("--copy-opacity", active ? Math.max(0, 1 - distance * 1.98).toFixed(3) : "0");
    }
    if (!vertical) carousel.screen.style.setProperty("--wash-opacity", Math.min(1, position).toFixed(3));
    carousel.arrows[0].disabled = nearest === 0;
    carousel.arrows[1].disabled = nearest === cards.length - 1;
    carousel.active = nearest;
    if (vertical) {
      const screenBox = carousel.screen.getBoundingClientRect();
      const bottom = captions[nearest].getBoundingClientRect().bottom-screenBox.top;
      carousel.screen.style.setProperty("--type-arrows-y",(bottom+16)/screenBox.height*100+"%");
    }
  }

  function syncPlayback(video) {
    if (video === playing) return;
    playing?.pause();
    playing = video;
    if (video) {
      video.muted = true;
      video.play().catch(() => {});
    }
  }

  function visibleAmount(screen) {
    const box = screen.getBoundingClientRect();
    return Math.max(0, Math.min(innerHeight, box.bottom) - Math.max(0, box.top)) / Math.min(innerHeight, box.height);
  }

  function update(timestamp) {
    frame = 0;
    const delta = lastFrame ? Math.min(timestamp - lastFrame, 60) : 16;
    lastFrame = timestamp;
    let waiting = false;
    let preview = null;
    paintSectionTransition();

    for (const layout of carousels) {
      const { section, screen, cards } = layout;
      const box = section.getBoundingClientRect();
      const range = section.offsetHeight - screen.offsetHeight;
      const raw = clamp(-box.top / Math.max(1, range), 0, 1) * (cards.length - 1);
      const target = reduced.matches ? Math.round(raw) : raw;
      const visible = visibleAmount(screen);
      const gap = Math.abs(layout.position - target);

      if (gap > .001 && visible > 0 && !reduced.matches) {
        layout.position = mix(layout.position, target, 1 - Math.exp(-delta / 64));
        waiting = true;
      } else {
        layout.position = target;
      }
      if (layout.painted !== layout.position) {
        paint(layout);
        layout.painted = layout.position;
      }
      if (!layout.vertical && visible > .2) section.setAttribute("data-seen", "");
      if (!layout.vertical && visible > .52 && !document.hidden && !reduced.matches && !screening.open && !document.getElementById("about").open) {
        preview = cards[layout.active].querySelector("video");
      }
    }
    syncPlayback(preview);
    if (waiting) requestUpdate();
    else lastFrame = 0;
  }

  function requestUpdate() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function pick(carousel, index) {
    const { section, screen, cards } = carousel;
    const selection = clamp(index, 0, cards.length - 1);
    const start = scrollY + section.getBoundingClientRect().top;
    const range = section.offsetHeight - screen.offsetHeight;
    window.scrollTo({ top: start + range * selection / (cards.length - 1), behavior: reduced.matches ? "instant" : "smooth" });
    requestUpdate();
  }

  function openPreview(title) {
    if (screening.open) return;
    previewTitle.textContent = title;
    screening.showModal();
  }

  function enlarge(card, carousel) {
    if (screening.open) return;
    resetPreview();
    const caption = carousel.captions[Number(card.dataset.slide)];
    const source = card.querySelector("video");
    const poster = card.querySelector("img");
    const link = caption.querySelector("a");
    if (link) {
      previewLink.href = link.href;
      previewLink.innerHTML = 'Visit website <span class="arrow-icon arrow-up-right" aria-hidden="true"></span>';
      previewLink.hidden = false;
    }
    if (!source) {
      previewImage.src = poster.getAttribute("src");
      previewImage.alt = poster.alt || caption.querySelector("h2").textContent;
      previewImage.hidden = false;
      openPreview(caption.querySelector("h2").textContent);
      return;
    }
    expandedFrom = source;
    expandedPosition = source.currentTime;
    syncPlayback(null);
    enlarged.src = source.getAttribute("src");
    enlarged.poster = poster.src;
    enlarged.hidden = false;
    enlarged.volume = 1;
    enlarged.muted = carousel.website;
    openPreview(caption.querySelector("h2").textContent);
    enlarged.play().catch(() => {});
  }

  document.addEventListener("portfolio:preview", event => {
    if (screening.open) return;
    resetPreview();
    const {video,title} = event.detail;
    expandedFrom = video;
    expandedPosition = video.currentTime;
    syncPlayback(null);
    enlarged.src = video.getAttribute("src");
    enlarged.poster = video.poster;
    enlarged.hidden = false;
    enlarged.muted = false;
    enlarged.volume = 1;
    openPreview(title);
    enlarged.play().catch(() => {});
  });

  document.querySelectorAll("[data-book]").forEach(cover => {
    cover.addEventListener("click", () => {
      if (screening.open) return;
      resetPreview();
      const {book,edition,pages} = cover.dataset;
      reading = { title: book, edition, pages: Number(pages), page: 1, turning: false, animation: null };
      previewBook.hidden = false;
      showPage(1);
      openPreview(book);
    });
  });

  function pageSource(book, page) {
    const number = String(page).padStart(String(book.pages).length,"0");
    return "assets/books/" + book.edition + "/page-" + number + ".jpg";
  }

  function showPage(page) {
    reading.page = page;
    bookPage.src = pageSource(reading,page);
    bookPage.alt = reading.title + ", page " + page;
    pageCount.value = page + " / " + reading.pages;
    previousPage.disabled = page === 1;
    nextPage.disabled = page === reading.pages;
    if (page < reading.pages) {
      const next = new Image();
      next.src = pageSource(reading,page + 1);
    }
  }

  async function turnPage(direction) {
    const book = reading;
    if (!book || book.turning) return;
    const page = book.page + direction;
    if (page < 1 || page > book.pages) return;
    if (reduced.matches) {
      showPage(page);
      return;
    }

    book.turning = true;
    try {
      const next = new Image();
      next.src = pageSource(book,page);
      await Promise.all([next.decode(),bookPage.decode()]);
      if (reading !== book) return;
      const coverTurn = book.page === 1 || page === 1;
      book.animation = animatePageTurn(pageCurl,bookPage,next,direction,coverTurn);
      const completed = await book.animation.finished;
      if (completed && reading === book) {
        showPage(page);
        try {
          await bookPage.decode();
        } finally {
          if (reading === book) book.animation.cancel();
        }
      }
    } catch {
      // Closing the reader cancels the turn. A failed image leaves the current page visible.
    } finally {
      book.animation = null;
      book.turning = false;
    }
  }

  previousPage.addEventListener("click", () => turnPage(-1));
  nextPage.addEventListener("click", () => turnPage(1));
  screening.addEventListener("keydown", event => {
    if (!reading || !["ArrowLeft","ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    turnPage(event.key === "ArrowLeft" ? -1 : 1);
  });
  pageSurface.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    pageGesture = {id: event.pointerId,x: event.clientX,y: event.clientY};
    pageSurface.setPointerCapture(event.pointerId);
  });
  pageSurface.addEventListener("pointerup", event => {
    if (pageGesture?.id !== event.pointerId) return;
    const dx = event.clientX - pageGesture.x;
    const dy = event.clientY - pageGesture.y;
    pageGesture = null;
    if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      turnPage(dx < 0 ? 1 : -1);
    } else if (Math.hypot(dx,dy) < 10) {
      const area = pageSurface.getBoundingClientRect();
      turnPage(event.clientX > area.left + area.width / 2 ? 1 : -1);
    }
  });
  pageSurface.addEventListener("pointercancel", () => { pageGesture = null; });

  enlarged.addEventListener("loadedmetadata", () => {
    if (screening.open && expandedPosition > 0 && expandedPosition < enlarged.duration) enlarged.currentTime = expandedPosition;
  });
  screening.querySelector(".screening-close").addEventListener("click", () => screening.close());
  screening.addEventListener("click", event => {
    if (event.target === screening) screening.close();
  });
  function resetPreview() {
    if (expandedFrom && Number.isFinite(enlarged.currentTime) && enlarged.currentTime < expandedFrom.duration) {
      expandedFrom.currentTime = enlarged.currentTime;
    }
    expandedFrom = null;
    enlarged.pause();
    enlarged.removeAttribute("src");
    enlarged.removeAttribute("poster");
    enlarged.load();
    enlarged.hidden = true;
    previewImage.removeAttribute("src");
    previewImage.hidden = true;
    reading?.animation?.cancel();
    reading = null;
    pageGesture = null;
    bookPage.removeAttribute("src");
    previewBook.hidden = true;
    previewLink.hidden = true;
  }
  screening.addEventListener("close", () => {
    if (screening.open) return;
    resetPreview();
    requestUpdate();
  });

  for (const carousel of carousels) {
    carousel.arrows.forEach((button,index) => button.addEventListener("click", () =>
      pick(carousel,carousel.active + (index === 0 ? -1 : 1))));
    carousel.track.addEventListener("click", event => {
      if (performance.now() < skipClickUntil) return;
      const card = event.target.closest("[data-slide]");
      if (!card) return;
      const index = Number(card.dataset.slide);
      if (index !== carousel.active) pick(carousel, index);
      else enlarge(card,carousel);
    });
    carousel.track.addEventListener("keydown", event => {
      const previous = carousel.vertical ? "ArrowUp" : "ArrowRight";
      const next = carousel.vertical ? "ArrowDown" : "ArrowLeft";
      if (event.key !== previous && event.key !== next && event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      const target = event.key === "Home" ? 0 : event.key === "End" ? carousel.cards.length - 1
        : carousel.active + (event.key === next ? 1 : -1);
      pick(carousel, target);
    });
    if (!carousel.vertical) {
      for (const card of carousel.cards) {
        const video = card.querySelector("video");
        if (!video) continue;
        video.addEventListener("playing", () => video.setAttribute("data-playing", ""));
        video.addEventListener("error", () => video.removeAttribute("data-playing"));
      }
      carousel.track.addEventListener("pointerdown", event => {
        if (event.button === 0 && event.isPrimary) {
          swipe = { carousel, id: event.pointerId, x: event.clientX, y: event.clientY };
        }
      });
    }
  }

  window.addEventListener("pointerup", event => {
    if (swipe?.id !== event.pointerId) return;
    const { carousel, x, y } = swipe;
    swipe = null;
    const dx = event.clientX - x;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(event.clientY - y) * 1.3) {
      skipClickUntil = performance.now() + 350;
      pick(carousel, carousel.active + Math.sign(dx));
    }
  });
  window.addEventListener("pointercancel", event => {
    if (swipe?.id === event.pointerId) swipe = null;
  });
  window.addEventListener("scroll", requestUpdate, { passive: true });
  window.addEventListener("resize", requestUpdate);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) syncPlayback(null);
    else requestUpdate();
  });
  reduced.addEventListener("change", requestUpdate);
  narrow.addEventListener("change", requestUpdate);
  requestUpdate();
})();
