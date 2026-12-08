(() => {
  "use strict";

  const { createFigurePhysics, joints, limbs, stepSeconds } = figurePhysics;
  const scene = document.querySelector(".home");
  const stage = scene.querySelector(".stage");
  const figureView = stage.querySelector(".figure-view");
  const control = scene.querySelector(".figure-control");
  const resetButton = stage.querySelector(".reset-figure");
  const image = stage.querySelector(".figure-image");
  const canvas = scene.querySelector(".figure-canvas");
  const masthead = document.querySelector(".masthead");
  const disciplineNav = document.querySelector(".disciplines");
  const wordmark = scene.querySelector(".identity h1");
  const glyphs = [...wordmark.querySelectorAll(".wordmark-letter")];
  const targets = [...glyphs, ...document.querySelectorAll("[data-figure-target]")];
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const width = 1024;
  const height = 1536;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const mix = (a, b, fraction) => a + (b - a) * fraction;

  function smooth(start, end, value) {
    const t = clamp((value - start) / (end - start), 0, 1);
    return t * t * (3 - 2 * t);
  }

  const waist = 906;
  const hitOrder = ["head", ...[2, 1, 0].flatMap(index => limbs.map(limb => limb.bones[index])), "body"];

  // The cut lines follow the empty pixels between sleeves, hands and jeans.
  // Shared vertices keep the pieces joined at the shoulders and hips.
  const armSeams = [
    [0, 219, 805], [407, 219, 805], [438, 399, 625], [510, 383, 642],
    [641, 373, 651], [685, 370, 651], [700, 369, 649], [720, 367, 652],
    [740, 367, 652], [760, 362, 656], [780, 357, 660], [800, 352, 661],
    [820, 349, 665], [840, 352, 662], [860, 345, 665], [880, 342, 674],
    [900, 347, 667], [920, 352, 664], [944, 353, 665], [960, 349, 663],
    [980, 347, 664], [1000, 341, 674], [1020, 344, 671], [1036, 334, 685],
    [1044, 328, 696], [1064, 219, 805], [height, 219, 805]
  ];
  const legSeam = [
    [waist, 511], [944, 511], [1020, 506], [1044, 504], [1060, 506], [1100, 505],
    [1240, 499], [1320, 495], [1410, 494], [height, 505]
  ];

  function seamAt(profile, y) {
    for (let index = 1; index < profile.length; index += 1) {
      const [nextY, ...end] = profile[index];
      if (y > nextY) continue;
      const [lastY, ...start] = profile[index - 1];
      const amount = clamp((y - lastY) / (nextY - lastY), 0, 1);
      return start.map((value, i) => mix(value, end[i], amount));
    }
    return profile.at(-1).slice(1);
  }

  function createMesh(isOpaque) {
    const vertices = [];
    const uv = [];
    const indices = [];
    const samples = [...new Set([
      ...Array.from({ length: 97 }, (_, index) => index * 16),
      ...armSeams.map(row => row[0]), ...legSeam.map(row => row[0])
    ])].sort((a, b) => a - b);

    function addStrip(top, bottom, columns, bounds, skin) {
      const rows = samples.filter(y => y >= top && y <= bottom);
      const offset = vertices.length;
      rows.forEach((y, row) => {
        const [left, right] = bounds(y);
        for (let column = 0; column <= columns; column += 1) {
          const x = mix(left, right, column / columns);
          const weights = skin(x, y).filter(([, amount]) => amount > 0);
          vertices.push({ x, y, weights, occupied: isOpaque(x, y) });
          uv.push(x / width, y / height);
          if (row === rows.length - 1 || column === columns) continue;
          const index = offset + row * (columns + 1) + column;
          const next = index + columns + 1;
          indices.push(index, index + 1, next, index + 1, next + 1, next);
        }
      });
    }

    for (const limb of limbs) {
      const positive = limb.side > 0;
      const top = limb.arm ? 407 : waist;
      const bottom = limb.arm ? 1044 : height;
      addStrip(top, bottom, limb.arm ? 12 : 18, y => {
        const [left, right] = seamAt(armSeams, y);
        const [center] = seamAt(legSeam, y);
        if (limb.arm) return positive ? [right, 805] : [219, left];
        return positive ? [center, right] : [left, center];
      }, (x, y) => {
        const [left, right] = seamAt(armSeams, y);
        const [center] = seamAt(legSeam, y);
        const distance = limb.arm ? Math.abs(x - (positive ? right : left)) : Math.abs(x - center);
        const attachment = limb.arm ? smooth(677, 708, y) : smooth(1020, 1062, y);
        const weight = smooth(top, top + (limb.arm ? 99 : 62), y) *
          mix(smooth(0, limb.arm ? 54 : 46, distance), 1, attachment);
        const [upper, lower, tip] = limb.bones;
        const joint = smooth(joints[lower][1] - 36, joints[lower][1] + 40, y);
        const end = smooth(joints[tip][1] - 20, joints[tip][1] + 24, y);
        return [["body", 1 - weight], [upper, weight * (1 - joint)],
          [lower, weight * (joint - end)], [tip, weight * end]];
      });
    }

    addStrip(0, waist, 31, y => seamAt(armSeams, y), (x, y) => {
      const neck = smooth(369, 430, y);
      return [["head", 1 - neck], ["body", neck]];
    });
    return { vertices, uv: new Float32Array(uv), positions: new Float32Array(uv.length),
      indices: new Uint16Array(indices) };
  }

  function readSilhouette() {
    const surface = document.createElement("canvas");
    surface.width = width;
    surface.height = height;
    const context = surface.getContext("2d");
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    return (x, y) => x >= 0 && x < width && y >= 0 && y < height &&
      data[(Math.floor(y) * width + Math.floor(x)) * 4 + 3] > 94;
  }

  function makeRenderer(gl, isOpaque) {
    const vertexSource = `
      attribute vec2 a_position;
      attribute vec2 a_uv;
      uniform vec2 u_view;
      varying vec2 v_uv;

      void main() {
        vec2 clip = a_position / u_view * 2.0 - 1.0;
        gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
        v_uv = a_uv;
      }
    `;
    const fragmentSource = `
      precision highp float;
      uniform sampler2D u_art;
      uniform vec2 u_gaze;
      uniform float u_blink;
      varying vec2 v_uv;
      const vec2 artSize = vec2(1024.0, 1536.0);

      vec4 animateEye(vec4 base, vec2 pixel, vec2 center) {
        vec2 p = pixel - center;
        if (abs(p.x) > 27.0 || abs(p.y) > 17.0) return base;
        float edge = p.x / 27.0;
        float upper = -13.0 + 6.6 * edge * edge;
        float lower = 13.5 * sqrt(max(0.0, 1.0 - edge * edge));
        float sclera = smoothstep(upper, upper + 1.2, p.y) *
          (1.0 - smoothstep(lower - 1.0, lower, p.y));

        const vec2 pupil = vec2(0.0, -8.5);
        float removed = (1.0 - smoothstep(12.35, 13.6, length(p - pupil))) * sclera;
        vec4 whiteL = texture2D(u_art, (center + vec2(-17.0, 4.0)) / artSize);
        vec4 whiteR = texture2D(u_art, (center + vec2(17.0, 4.0)) / artSize);
        vec4 restored = mix(base, mix(whiteL, whiteR, clamp(edge * 0.5 + 0.5, 0.0, 1.0)), removed);
        vec2 travel = u_gaze * vec2(8.0, 6.2);
        float iris = (1.0 - smoothstep(11.7, 12.65, length(p - pupil - travel))) * sclera;
        vec4 irisInk = texture2D(u_art, (center + vec2(0.0, -6.0)) / artSize);
        base = mix(base, mix(restored, irisInk, iris), smoothstep(0.015, 0.12, length(u_gaze)));

        float lid = mix(-18.0, 17.0, u_blink) - 4.2 * edge * edge;
        float cover = 1.0 - smoothstep(lid - 1.2, lid + 1.6, p.y);
        vec4 skin = texture2D(u_art, (center + vec2(p.x * 0.52, 41.0 + p.y * 0.20)) / artSize);
        float ink = 1.0 - smoothstep(0.6, 2.8, abs(p.y - lid + 0.5));
        vec4 eyelid = mix(skin, vec4(0.115, 0.060, 0.036, 1.0), ink);
        return mix(base, eyelid, sclera * cover);
      }

      void main() {
        vec2 pixel = v_uv * artSize;
        vec4 ink = texture2D(u_art, v_uv);
        ink = animateEye(ink, pixel, vec2(470.0, 243.0));
        ink = animateEye(ink, pixel, vec2(564.0, 242.0));
        gl_FragColor = ink;
      }
    `;

    function compile(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader));
      }
      return shader;
    }

    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program));
    }
    gl.useProgram(program);
    const mesh = createMesh(isOpaque);

    function attribute(name, data, usage) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, usage);
      const index = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, 2, gl.FLOAT, false, 0, 0);
      return buffer;
    }

    attribute("a_uv", mesh.uv, gl.STATIC_DRAW);
    const position = attribute("a_position", mesh.positions, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    if (gl.getError() !== gl.NO_ERROR) throw new Error("Could not load the artwork texture.");

    gl.uniform1i(gl.getUniformLocation(program, "u_art"), 0);
    const viewportUniform = gl.getUniformLocation(program, "u_view");
    const gazeUniform = gl.getUniformLocation(program, "u_gaze");
    const blinkUniform = gl.getUniformLocation(program, "u_blink");
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    return (view, pose, gazeX, gazeY, blink) => {
      const bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
      for (let index = 0; index < mesh.vertices.length; index += 1) {
        const { x, y, weights, occupied } = mesh.vertices[index];
        let restX = 0;
        let restY = 0;
        for (const [name, weight] of weights) {
          const bone = pose[name];
          restX += (bone.cos * x - bone.sin * y + bone.x) * weight;
          restY += (bone.sin * x + bone.cos * y + bone.y) * weight;
        }
        const screenX = view.left + restX * view.scale;
        const screenY = view.top + restY * view.scale;
        mesh.positions[index * 2] = screenX;
        mesh.positions[index * 2 + 1] = screenY;
        if (occupied) {
          bounds.left = Math.min(bounds.left, screenX);
          bounds.right = Math.max(bounds.right, screenX);
          bounds.top = Math.min(bounds.top, screenY);
          bounds.bottom = Math.max(bounds.bottom, screenY);
        }
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(viewportUniform, view.width, view.height);
      gl.uniform2f(gazeUniform, gazeX, gazeY);
      gl.uniform1f(blinkUniform, blink);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindBuffer(gl.ARRAY_BUFFER, position);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.positions);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
      return bounds;
    };
  }

  function inverse(point, transform) {
    const x = point[0] - transform.x;
    const y = point[1] - transform.y;
    return [transform.cos * x + transform.sin * y, -transform.sin * x + transform.cos * y];
  }

  function positionControl(bounds) {
    const left = Math.max(0, bounds.left - 8);
    const top = Math.max(0, bounds.top - 8);
    const right = Math.min(scene.clientWidth, bounds.right + 8);
    const bottom = Math.min(scene.clientHeight, bounds.bottom + 8);
    control.style.transform = `translate(${left.toFixed(2)}px, ${top.toFixed(2)}px)`;
    control.style.width = `${Math.max(0, right - left).toFixed(2)}px`;
    control.style.height = `${Math.max(0, bottom - top).toFixed(2)}px`;
  }

  function boneAt(x, y) {
    if (y < 405) return "head";
    const [left, right] = seamAt(armSeams, y);
    const arm = y >= 407 && y <= 1044 && (x < left || x > right);
    if (!arm && y < waist) return "body";
    const [center] = seamAt(legSeam, y);
    const side = x < (arm ? (left + right) / 2 : center) ? -1 : 1;
    const { bones: [upper, lower, tip] } = limbs.find(limb => limb.arm === arm && limb.side === side);
    return y < joints[lower][1] ? upper : y < joints[tip][1] ? lower : tip;
  }

  function measureTargets(origin) {
    const measure = document.createElement("canvas").getContext("2d");
    return targets.map(element => {
      element.style.removeProperty("transform");
      const isLetter = element.classList.contains("wordmark-letter");
      const font = getComputedStyle(element);
      measure.font = `${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
      const box = element.getBoundingClientRect();
      const ink = measure.measureText(element.textContent);
      const x = isLetter ? (ink.actualBoundingBoxRight - ink.actualBoundingBoxLeft) * .5 : box.width * .5;
      const baseline = (box.height - ink.fontBoundingBoxAscent - ink.fontBoundingBoxDescent) * .5 +
        ink.fontBoundingBoxAscent;
      const y = isLetter ? baseline + (ink.actualBoundingBoxDescent - ink.actualBoundingBoxAscent) * .5 : box.height * .5;
      const halfWidth = isLetter ? Math.max(2, (ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight) * .49) : box.width * .48;
      const halfHeight = isLetter ? Math.max(2, (ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent) * .49) : box.height * .5;
      element.style.transformOrigin = `${x}px ${y}px`;
      return { element, wordmark: isLetter, masthead: masthead.contains(element), sidebar: disciplineNav.contains(element),
        restX: box.left - origin.left + x, restY: box.top - origin.top + y,
        halfWidth, halfHeight, range: Math.hypot(halfWidth, halfHeight),
        mass: clamp(38 / Math.sqrt(halfWidth * halfHeight), .82, 2.4) };
    });
  }

  function paintTargets(letters) {
    for (const letter of letters) {
      if (!letter.moving || letter.disabled) continue;
      const x = (letter.x - letter.restX).toFixed(2);
      const y = (letter.y - letter.restY).toFixed(2);
      const transform = `translate(${x}px, ${y}px) rotate(${letter.angle.toFixed(4)}rad)`;
      if (letter.painted === transform) continue;
      letter.element.style.transform = transform;
      letter.painted = transform;
    }
  }

  function startRig(render, isOpaque) {
    const physics = createFigurePhysics();
    const view = { width: 0, height: 0, scale: 0, left: 0, top: 0 };
    const gaze = { x: 0, y: 0, targetX: 0, targetY: 0 };
    let pose;
    let drag = null;
    let animation = 0;
    let lastFrame = 0;
    let accumulated = 0;
    let time = 0;
    let nextBlink = 2;
    let lastImpact = -1;
    let visible = true;
    let lost = false;
    let sceneTop;

    function measure() {
      const origin = scene.getBoundingClientRect();
      const dock = figureView.getBoundingClientRect();
      const width = scene.clientWidth;
      const height = scene.clientHeight;
      const scale = Math.min(dock.height * .82, dock.width * 2.22) / 1536;
      const left = dock.left - origin.left + (dock.width - 1024 * scale) / 2;
      const top = dock.top - origin.top + (dock.height - 1536 * scale) / 2;
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      if (!scale || (view.width === width && view.height === height && view.scale === scale &&
          view.left === left && view.top === top)) return;

      clearGrip();
      Object.assign(view, { width, height, scale, left, top });
      physics.configure(view, measureTargets(origin));
      pose = physics.pose();
      sceneTop = undefined;
    }

    function setTargetDisabled(item, disabled) {
      if (item.disabled === disabled) return;
      item.disabled = disabled;
      if (!disabled) return;
      physics.resetLetter(item);
      item.element.style.removeProperty("transform");
      item.painted = "";
    }

    function syncFixedTargets() {
      const origin = scene.getBoundingClientRect();
      if (origin.top === sceneTop) return;
      const movement = (sceneTop ?? origin.top) - origin.top;
      sceneTop = origin.top;
      const sidebarActive = origin.top >= -2;
      for (const item of physics.letters) {
        if (item.masthead) {
          item.y += movement;
          item.restY += movement;
          setTargetDisabled(item, item.restY >= origin.height);
        } else if (item.sidebar) {
          setTargetDisabled(item, !sidebarActive);
          if (!sidebarActive) continue;
          const anchor = item.element.parentElement.getBoundingClientRect();
          const x = anchor.left - origin.left + anchor.width * .5;
          const y = anchor.top - origin.top + anchor.height * .5;
          item.x += x - item.restX;
          item.y += y - item.restY;
          item.restX = x;
          item.restY = y;
        }
      }
    }

    function localPointer(event) {
      const origin = scene.getBoundingClientRect();
      return [event.clientX - origin.left, event.clientY - origin.top];
    }

    function hitTest(x, y) {
      if (!pose) return;
      const point = [(x - view.left) / view.scale, (y - view.top) / view.scale];
      for (const bone of hitOrder) {
        const source = inverse(point, pose[bone]);
        if (isOpaque(...source) && boneAt(...source) === bone) return { bone, source };
      }
    }

    function run(timestamp) {
      const dt = lastFrame ? Math.min((timestamp - lastFrame) / 1000, .05) : 1 / 60;
      lastFrame = timestamp;
      time += dt;
      syncFixedTargets();
      accumulated += dt;
      while (accumulated >= stepSeconds) {
        physics.step();
        accumulated -= stepSeconds;
      }
      if (physics.takeImpact() > 130 && time - lastImpact > .24) lastImpact = time;
      const blinkPosition = (time - nextBlink) / .19;
      const idleBlink = blinkPosition > 0 && blinkPosition < 1 ? Math.sin(Math.PI * blinkPosition) : 0;
      if (blinkPosition >= 1) nextBlink = time + 2.9 + Math.random() * 2.0;
      const impactBlink = Math.max(0, 1 - (time - lastImpact) / .19);
      const follow = 1 - Math.exp(-12 * dt);
      gaze.x = mix(gaze.x, gaze.targetX, follow);
      gaze.y = mix(gaze.y, gaze.targetY, follow);
      if (pose) {
        pose = physics.pose();
        positionControl(render(view, pose, gaze.x, gaze.y, Math.max(idleBlink, impactBlink)));
        paintTargets(physics.letters);
        scene.setAttribute("data-figure-ready", "");
      }
      animation = requestAnimationFrame(run);
    }

    function toss() {
      if (!pose || reducedMotion.matches || lost || drag) return;
      physics.toss();
    }

    function clearGrip() {
      const id = drag?.id;
      drag = null;
      control.removeAttribute("data-drag");
      if (id !== undefined && control.hasPointerCapture(id)) control.releasePointerCapture(id);
    }

    function reset() {
      clearGrip();
      physics.reset();
      for (const item of physics.letters) {
        item.element.style.removeProperty("transform");
        item.painted = "";
      }
      gaze.x = gaze.y = gaze.targetX = gaze.targetY = 0;
      lastImpact = -1;
    }

    control.addEventListener("pointermove", event => {
      if (reducedMotion.matches || lost) return;
      const hovering = event.pointerType === "mouse" && Boolean(hitTest(...localPointer(event)));
      control.toggleAttribute("data-hover", hovering);
      if (hovering) {
        scene.style.setProperty("--drag-x", event.clientX + "px");
        scene.style.setProperty("--drag-y", (event.clientY - scene.getBoundingClientRect().top) + "px");
      }
    });
    control.addEventListener("pointerleave", () => control.removeAttribute("data-hover"));

    control.addEventListener("pointerdown", event => {
      if (reducedMotion.matches || lost || drag || !event.isPrimary || event.button !== 0) return;
      const [x, y] = localPointer(event);
      const hit = hitTest(x, y);
      if (!hit) return;
      event.preventDefault();
      if (document.activeElement === control) control.blur();
      physics.grab(hit.bone, hit.source, x, y);
      drag = { id: event.pointerId, x, y, vx: 0, vy: 0, time: event.timeStamp };
      control.setPointerCapture(event.pointerId);
      control.setAttribute("data-drag", hit.bone);
    });

    window.addEventListener("pointermove", event => {
      if (!pose || !animation) return;
      const [x, y] = localPointer(event);
      if (event.pointerType === "mouse") {
        const face = pose.head;
        const faceX = view.left + view.scale * (face.cos * 512 - face.sin * 243 + face.x);
        const faceY = view.top + view.scale * (face.sin * 512 + face.cos * 243 + face.y);
        const dx = x - faceX;
        const dy = y - faceY;
        const gazeScale = Math.max(54, view.scale * 280);
        gaze.targetX = clamp((face.cos * dx + face.sin * dy) / gazeScale, -1, 1);
        gaze.targetY = clamp((-face.sin * dx + face.cos * dy) / gazeScale, -1, 1);
      }
      if (drag?.id !== event.pointerId) return;
      const dt = Math.max(8, event.timeStamp - drag.time) / 1000;
      drag.vx = mix(drag.vx, (x - drag.x) / dt, .57);
      drag.vy = mix(drag.vy, (y - drag.y) / dt, .57);
      Object.assign(drag, { x, y, time: event.timeStamp });
      physics.moveGrip(x, y);
    }, { passive: true });

    function release(event) {
      if (drag?.id !== event.pointerId) return;
      const amount = event.type === "pointerup" ?
        clamp(1 - (event.timeStamp - drag.time) / 134, 0, 1) : 0;
      physics.release(drag.vx * amount, drag.vy * amount);
      clearGrip();
    }

    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    control.addEventListener("lostpointercapture", release);
    control.addEventListener("pointerleave", () => control.removeAttribute("data-hover"));
    control.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      if (!event.repeat) toss();
    });
    control.addEventListener("click", event => {
      if (event.detail === 0) toss();
    });
    control.addEventListener("dblclick", reset);
    resetButton.addEventListener("click", reset);
    stage.addEventListener("figure:reset", reset);
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && animation && !event.defaultPrevented && !document.querySelector("dialog[open]")) reset();
    });

    function syncAnimation() {
      syncFixedTargets();
      const idle = reducedMotion.matches || lost || !visible || document.hidden || stage.hasAttribute("data-panel");
      scene.toggleAttribute("data-rig", !reducedMotion.matches && !lost);
      control.disabled = reducedMotion.matches;
      if (reducedMotion.matches || lost) {
        scene.removeAttribute("data-figure-ready");
        reset();
      }
      if (idle && animation) {
        cancelAnimationFrame(animation);
        animation = 0;
        if (drag) {
          physics.release(0, 0);
          clearGrip();
        }
      } else if (!idle && !animation) {
        lastFrame = accumulated = 0;
        animation = requestAnimationFrame(run);
      }
    }

    reducedMotion.addEventListener("change", syncAnimation);
    document.addEventListener("visibilitychange", syncAnimation);
    const observer = new ResizeObserver(measure);
    observer.observe(scene);
    observer.observe(figureView);
    new MutationObserver(syncAnimation).observe(stage, { attributes: true, attributeFilter: ["data-panel"] });
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncAnimation();
    }).observe(scene);
    canvas.addEventListener("webglcontextlost", () => {
      lost = true;
      syncAnimation();
      fallbackMotion();
    });
    measure();
    syncAnimation();
  }

  function fallbackMotion() {
    let movement;
    control.setAttribute("aria-label", "Figurine. Press to move it.");
    const update = () => {
      control.disabled = reducedMotion.matches;
      scene.toggleAttribute("data-figure-ready", !reducedMotion.matches && image.naturalWidth > 0);
      const bounds = image.getBoundingClientRect();
      const origin = scene.getBoundingClientRect();
      positionControl({
        left: bounds.left - origin.left + bounds.width * .24,
        right: bounds.right - origin.left - bounds.width * .25,
        top: bounds.top - origin.top,
        bottom: bounds.bottom - origin.top
      });
    };
    update();
    new ResizeObserver(update).observe(figureView);
    reducedMotion.addEventListener("change", update);
    resetButton.addEventListener("click", () => movement?.cancel());
    control.addEventListener("click", () => {
      const centered = "translate(-50%, -50%)";
      movement?.cancel();
      movement = image.animate([
        { transform: centered },
        { transform: `${centered} translateY(-7px) rotate(-4deg)` },
        { transform: `${centered} rotate(2deg)` },
        { transform: centered }
      ], { duration: 620, easing: "ease-out" });
    });
  }

  function decodeArtwork() {
    if (location.protocol !== "file:") return image.decode();

    // The direct-open page needs an origin-clean texture for both canvases.
    return new Promise((resolve, reject) => {
      const artwork = document.createElement("script");
      artwork.src = "assets/action-figs-local.js";
      artwork.addEventListener("load", () => image.decode().then(resolve, reject), { once: true });
      artwork.addEventListener("error", reject, { once: true });
      document.head.append(artwork);
    });
  }

  Promise.all([decodeArtwork(), document.fonts.ready]).then(() => {
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true });
    if (!gl) return fallbackMotion();
    const isOpaque = readSilhouette();
    startRig(makeRenderer(gl, isOpaque), isOpaque);
  }).catch(fallbackMotion);
})();
