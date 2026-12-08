(() => {
  "use strict";

  const rack = document.querySelector(".clothing-display");
  const stage = rack.querySelector(".rack-stage");
  const canvas = rack.querySelector(".rack-scene");
  const caption = rack.querySelector(".rack-caption");
  const controls = rack.querySelector(".rack-inspect");
  const label = controls.querySelector("[data-rack-name]");
  const front = controls.querySelector('[data-rack-side="front"]');
  const back = controls.querySelector('[data-rack-side="back"]');
  const previous = controls.querySelector("[data-rack-previous]");
  const next = controls.querySelector("[data-rack-next]");
  const close = controls.querySelector("[data-rack-close]");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const spring = value => ({ value, velocity: 0 });
  const items = [...stage.querySelectorAll(".rack-item")].map(button => ({
    button,
    art: button.querySelector(".rack-art"),
    label: button.getAttribute("aria-label"),
    hasBack: button.querySelector(".rack-face-back") !== null,
    position: parseFloat(button.style.getPropertyValue("--rack-position")) / 100,
    turn: spring(78),
    slide: spring(0),
    lift: spring(0),
    sway: spring(0),
    twist: spring(0),
    drift: spring(0)
  }));
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const nearestTurn = (from, to) => to + 360 * Math.round((from - to) / 360);
  let stageWidth = 0;
  let pitch = 0;
  let frame = 0;
  let previousTime = 0;
  let preview = -1;
  let selection = -1;
  let showingBack = false;
  let angle = 0;
  let gesture = null;
  let ignoreClickUntil = 0;
  let renderer = null;
  let lastInspected = -1;
  const inspection = spring(0);

  function move(spring, target, elapsed, tension, damping) {
    const delta = target - spring.value;
    if (reduced.matches || (Math.abs(delta) < .035 && Math.abs(spring.velocity) < .08)) {
      spring.value = target;
      spring.velocity = 0;
      return false;
    }
    spring.velocity += (tension * delta - damping * spring.velocity) * elapsed;
    spring.value += spring.velocity * elapsed;
    return true;
  }

  function requestFrame() {
    if (!frame) frame = requestAnimationFrame(paint);
  }

  function paintTurntable(item) {
    if (!item.frames) return;
    const frame = Math.round(((item.turn.value % 360) + 360) % 360 / 7.5) % 48;
    item.frames.style.backgroundPosition = (frame % 8) * 100/7 + "% " + Math.floor(frame/8)*20 + "%";
  }

  async function loadTurntables() {
    await Promise.all(items.map(async item => {
      if (item.frames || item.loadingFrames) return;
      item.loadingFrames = true;
      const path = "assets/clothing/" + item.button.dataset.garment + "-turntable.webp";
      const image = new Image();
      image.src = path;
      try {
        await image.decode();
        const frame = document.createElement("span");
        frame.className = "rack-frame";
        frame.style.backgroundImage = 'url("' + path + '")';
        item.art.append(frame);
        item.frames = frame;
        paintTurntable(item);
        item.button.setAttribute("data-turntable", "");
      } catch {
        // The individual garment photographs still provide both inspection views.
      } finally {
        item.loadingFrames = false;
      }
    }));
  }

  function measure() {
    stageWidth = stage.clientWidth;
    pitch = stageWidth * (items[1].position - items[0].position);
    for (const item of items) {
      item.width = item.art.offsetWidth;
      item.height = item.art.offsetHeight;
      const face = item.art.querySelector(".rack-face-front");
      item.bodyHeight = face.offsetHeight;
      item.top = item.button.offsetTop;
      item.drop = face.offsetTop;
      const depth = { tshirt: .165, kemeja: .146, jersey: .146 }[item.button.dataset.category];
      const width = renderer ? item.bodyHeight * .83 : item.width;
      const thickness = renderer ? item.bodyHeight * depth : 0;
      const cos = clamp((pitch * .85 - thickness) / Math.max(width, 1), .065, .39);
      item.restAngle = Math.acos(cos) * 180 / Math.PI;
    }
    renderer?.measure();
    requestFrame();
  }

  function paint(timestamp) {
    frame = 0;
    const wallTime = previousTime ? (timestamp - previousTime) / 1000 : 1 / 60;
    const elapsed = Math.min(wallTime, 1 / 35);
    previousTime = timestamp;
    const highlighted = selection < 0 ? preview : selection;
    const active = items[highlighted];
    const spread = active ? Math.max(0, Math.min(stageWidth * .15, active.width * .40 - pitch * .45)) : 0;
    let moving = move(inspection, selection >= 0 ? 1 : 0, elapsed, 137, 22);

    items.forEach((item, i) => {
      const base = item.position * stageWidth;
      const offset = i - highlighted;
      const open = selection === i;
      const nearby = active && offset !== 0 ? Math.exp(-Math.abs(offset) * .48) : 0;
      const shift = open ? stageWidth * .5 - base
        : clamp(base + Math.sign(offset) * spread * nearby, stageWidth * .055, stageWidth * .945) - base;
      const dragAngle = gesture?.active && gesture.selected === i ? gesture.angle : angle;
      const resting = preview === i && selection < 0 ? 20 : item.restAngle + nearby * 4;
      const yaw = open ? dragAngle : nearestTurn(item.turn.value, resting);
      const lift = open ? -Math.min(34, item.height * .075) : 0;
      const swing = clamp(-item.slide.velocity / Math.max(stageWidth, 1) * 13, -12, 12);

      moving = move(item.slide, shift, elapsed, 172, 23) || moving;
      moving = move(item.lift, lift, elapsed, 155, 22) || moving;
      // Use real frame time for rotation so slow frames do not slow the flip.
      const held = open && gesture?.active;
      const before = item.turn.value;
      const progress = held || reduced.matches ? 1 : -Math.expm1(-Math.log(2)*wallTime/.055);
      item.turn.value += (yaw-before)*progress;
      if (Math.abs(yaw-item.turn.value) < .07) item.turn.value = yaw;
      item.turn.velocity = (item.turn.value-before)/Math.max(.001,wallTime);
      moving = item.turn.value !== yaw || moving;
      moving = move(item.sway, swing, elapsed, 96, 12) || moving;
      const twist = reduced.matches ? 0 : clamp(-item.turn.velocity * .012, -6, 6);
      const drift = clamp(-item.slide.velocity / Math.max(stageWidth, 1) * 9, -6, 6);
      moving = move(item.twist, twist, elapsed, 118, 15) || moving;
      moving = move(item.drift, drift, elapsed, 92, 12) || moving;

      const style = item.button.style;
      style.setProperty("--rail-travel", item.slide.value.toFixed(2) + "px");
      style.setProperty("--hanger-lift", item.lift.value.toFixed(2) + "px");
      style.setProperty("--hanger-yaw", item.turn.value.toFixed(2) + "deg");
      style.setProperty("--hanger-sway", item.sway.value.toFixed(2) + "deg");
      const radians = item.turn.value * Math.PI / 180;
      const facing = Math.abs(Math.cos(radians));
      style.setProperty("--profile-opacity", facing < .36 ? 1 : 0);
      style.setProperty("--profile-direction", Math.sin(radians) < 0 ? -1 : 1);
      style.setProperty("--garment-light", (.92 + facing * .08).toFixed(3));
      paintTurntable(item);
    });
    const focus = selection >= 0 || inspection.value > .015 ? lastInspected : -1;
    renderer?.render(focus, preview, clamp(inspection.value, 0, 1));
    if (moving) requestFrame();
    else previousTime = 0;
  }

  function showPreview(index) {
    if (index === preview || selection >= 0) return;
    items[preview]?.button.removeAttribute("data-preview");
    preview = index;
    items[preview]?.button.setAttribute("data-preview", "");
    caption.textContent = items[preview]?.label ?? "";
    requestFrame();
  }

  function updateSide() {
    front.setAttribute("aria-pressed", String(!showingBack));
    back.setAttribute("aria-pressed", String(showingBack));
  }

  function select(index, focusControls = false) {
    if (selection === index) return;
    items[selection]?.button.setAttribute("aria-pressed", "false");
    items[preview]?.button.removeAttribute("data-preview");
    preview = -1;
    caption.textContent = "";
    selection = index;
    const item = items[selection];
    showingBack = false;
    controls.hidden = !item;
    rack.toggleAttribute("data-inspecting", Boolean(item));
    if (item) {
      lastInspected = index;
      angle = nearestTurn(item.turn.value, 0);
      item.button.setAttribute("aria-pressed", "true");
      label.textContent = item.label;
      back.hidden = !item.hasBack;
      previous.disabled = index === 0;
      next.disabled = index === items.length - 1;
      updateSide();
      if (focusControls) close.focus({ preventScroll: true });
    }
    requestFrame();
  }

  function closeSelection() {
    const item = items[selection];
    select(-1);
    item?.button.focus({ preventScroll: true });
  }

  function flip(value, direction) {
    if (!items[selection]?.hasBack || value === showingBack) return;
    showingBack = value;
    const current = items[selection].turn.value;
    angle = nearestTurn(current,value ? 180 : 0);
    if (direction && Math.abs(Math.abs(angle-current)-180)<.1) angle=current+direction*180;
    updateSide();
    requestFrame();
  }

  function browseAt(event) {
    const box = stage.getBoundingClientRect();
    const fraction = (event.clientX - box.left) / box.width;
    const first = items[0].position;
    const last = items.at(-1).position;
    const index = clamp(Math.round((fraction - first) * (items.length - 1) / (last - first)), 0, items.length - 1);
    const insideRow = fraction >= first - .075 && fraction <= last + .075 &&
      event.clientY >= box.top && event.clientY <= box.bottom;
    showPreview(insideRow ? index : -1);
  }

  stage.addEventListener("click", event => {
    if (performance.now() < ignoreClickUntil) return;
    const button = event.target.closest(".rack-item");
    if (!button) return;
    const index = items.findIndex(item => item.button === button);
    if (index === selection) flip(!showingBack);
    else select(index, event.detail === 0);
  });
  stage.addEventListener("focusin", event => {
    if (!event.target.matches(".rack-item:focus-visible")) return;
    showPreview(items.findIndex(item => item.button === event.target));
  });
  stage.addEventListener("focusout", event => {
    if (!stage.contains(event.relatedTarget)) showPreview(-1);
  });
  stage.addEventListener("pointerleave", () => {
    if (!gesture?.active) showPreview(-1);
  });
  stage.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || gesture) return;
    const current = items[selection]?.turn.value ?? angle;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, selected: selection, base: current, angle: current, active: false };
  });
  stage.addEventListener("pointermove", event => {
    if (gesture?.id !== event.pointerId) {
      if (event.pointerType === "mouse") browseAt(event);
      return;
    }
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.active && Math.abs(dx) > 4 && Math.abs(dx) > Math.abs(dy) * 1.12) {
      gesture.active = true;
      stage.setPointerCapture(event.pointerId);
      stage.setAttribute("data-dragging", "");
    }
    if (!gesture.active) return;
    if (selection < 0) browseAt(event);
    else if (items[selection].hasBack) {
      const span = Math.max(48,items[selection].bodyHeight*.64);
      gesture.angle = gesture.base + clamp(dx * 180 / span, -180, 180);
      requestFrame();
    }
  });

  function endGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    const old = gesture;
    gesture = null;
    stage.removeAttribute("data-dragging");
    if (!old.active) return;
    ignoreClickUntil = performance.now() + 140;
    const dx = event.clientX - old.x;
    if (selection >= 0 && items[selection].hasBack && event.type === "pointerup") {
      const travel = old.angle-old.base;
      if (Math.abs(travel)>35) {
        const destination = Math.round((old.base+Math.sign(travel)*100)/180)*180;
        showingBack = Math.abs(destination/180)%2 === 1;
        angle = destination;
        updateSide();
      }
    }
    showPreview(-1);
    requestFrame();
  }
  window.addEventListener("pointerup", endGesture);
  window.addEventListener("pointercancel", endGesture);

  front.addEventListener("click", () => flip(false));
  back.addEventListener("click", () => flip(true));
  previous.addEventListener("click", () => select(selection - 1));
  next.addEventListener("click", () => select(selection + 1));
  close.addEventListener("click", closeSelection);
  rack.addEventListener("keydown", event => {
    if (selection < 0) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeSelection();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      select(clamp(selection + (event.key === "ArrowLeft" ? -1 : 1), 0, items.length - 1), true);
    }
  });

  const loadScene = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return;
    loadScene.disconnect();
    try {
      renderer = await createGarmentScene(canvas, stage, items);
      if (!renderer) { await loadTurntables(); return; }
      canvas.hidden = false;
      rack.setAttribute("data-3d", "");
      measure();
    } catch (error) {
      console.warn("Clothing rack is using the photographic fallback.", error);
      await loadTurntables();
    }
  }, { rootMargin: "200px" });
  loadScene.observe(rack);
  canvas.addEventListener("webglcontextlost", () => {
    renderer = null;
    canvas.hidden = true;
    rack.removeAttribute("data-3d");
    measure();
    loadTurntables();
  });

  reduced.addEventListener("change", requestFrame);
  new ResizeObserver(measure).observe(stage);
  measure();
})();
