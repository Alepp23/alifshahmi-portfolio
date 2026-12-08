const figurePhysics = (() => {
  "use strict";

  const stepSeconds = 1 / 120;

  // Measured on the full-resolution sprite. Left and right are from the viewer.
  const joints = {
    neck: [511, 402], pelvis: [510, 905], headCenter: [510, 231],
    leftShoulder: [380, 477], leftElbow: [316, 730], leftWrist: [305, 894], leftHand: [311, 986],
    rightShoulder: [644, 478], rightElbow: [709, 733], rightWrist: [712, 899], rightHand: [708, 984],
    leftHip: [431, 921], leftKnee: [408, 1183], leftAnkle: [401, 1453], leftToe: [372, 1501],
    rightHip: [582, 921], rightKnee: [593, 1184], rightAnkle: [609, 1455], rightToe: [635, 1503]
  };

  const limbs = [
    { bones: ["leftShoulder", "leftElbow", "leftWrist"], tip: "leftHand", side: -1, arm: true },
    { bones: ["rightShoulder", "rightElbow", "rightWrist"], tip: "rightHand", side: 1, arm: true },
    { bones: ["leftHip", "leftKnee", "leftAnkle"], tip: "leftToe", side: -1, arm: false },
    { bones: ["rightHip", "rightKnee", "rightAnkle"], tip: "rightToe", side: 1, arm: false }
  ];

  const core = ["neck", "pelvis", "leftShoulder", "rightShoulder", "leftHip", "rightHip"];
  const segments = {
    body: ["neck", "pelvis"],
    head: ["neck", "headCenter"],
    ...Object.fromEntries(limbs.flatMap(({ bones, tip }) =>
      bones.map((bone, i) => [bone, [bone, bones[i + 1] ?? tip]])))
  };
  const links = [
    ...core.flatMap((name, i) => core.slice(i + 1).map(other => [name, other])),
    ...Object.entries(segments).filter(([name]) => name !== "body").map(([, segment]) => segment)
  ];
  const hinges = [
    ["leftShoulder", "leftElbow", "leftWrist", -2.45, .36],
    ["rightShoulder", "rightElbow", "rightWrist", -.36, 2.45],
    ["leftElbow", "leftWrist", "leftHand", -1.33, 1.33],
    ["rightElbow", "rightWrist", "rightHand", -1.33, 1.33],
    ["leftHip", "leftKnee", "leftAnkle", -1.85, 1.70],
    ["rightHip", "rightKnee", "rightAnkle", -1.70, 1.85],
    ["leftKnee", "leftAnkle", "leftToe", -1.72, 1.04],
    ["rightKnee", "rightAnkle", "rightToe", -1.04, 1.72]
  ];
  const colliderLayout = [
    ["neck", "headCenter", 1.46, 127], ["neck", "headCenter", .83, 105],
    ["neck", "pelvis", .22, 132], ["neck", "pelvis", .48, 147], ["neck", "pelvis", .75, 151],
    ...limbs.flatMap(({ bones: [upper, lower, end], tip, arm }) => [
      [upper, lower, .35, arm ? 60 : 76], [upper, lower, .81, arm ? 48 : 76],
      [lower, end, .23, arm ? 45 : 74], [lower, end, .73, arm ? 40 : 68],
      [end, tip, .76, arm ? 35 : 49]
    ])
  ];

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const angleDifference = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
  const direction = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

  function span(a, b, fraction) {
    const left = 1 - fraction;
    const right = fraction;
    const weight = a.mass * left ** 2 + b.mass * right ** 2;
    return { a, b, left, right, weight, moveA: a.mass * left / weight, moveB: b.mass * right / weight };
  }

  function center(contact) {
    const { a, b, left, right } = contact;
    return [a.x * left + b.x * right, a.y * left + b.y * right];
  }

  function velocity(contact) {
    const { a, b, left, right } = contact;
    return [((a.x - a.oldX) * left + (b.x - b.oldX) * right) / stepSeconds,
      ((a.y - a.oldY) * left + (b.y - b.oldY) * right) / stepSeconds];
  }

  function project(contact, dx, dy, preserveVelocity) {
    const { a, b, moveA, moveB } = contact;
    a.x += dx * moveA;
    a.y += dy * moveA;
    b.x += dx * moveB;
    b.y += dy * moveB;
    if (preserveVelocity) {
      a.oldX += dx * moveA;
      a.oldY += dy * moveA;
      b.oldX += dx * moveB;
      b.oldY += dy * moveB;
    }
  }

  function accelerate(contact, vx, vy) {
    contact.a.oldX -= vx * contact.moveA * stepSeconds;
    contact.a.oldY -= vy * contact.moveA * stepSeconds;
    contact.b.oldX -= vx * contact.moveB * stepSeconds;
    contact.b.oldY -= vy * contact.moveB * stepSeconds;
  }

  function circleAgainstLetter(x, y, radius, letter) {
    const dx = x - letter.x;
    const dy = y - letter.y;
    const { cos, sin, halfWidth, halfHeight } = letter;
    const localX = dx * cos + dy * sin;
    const localY = -dx * sin + dy * cos;
    const edgeX = clamp(localX, -halfWidth, halfWidth);
    const edgeY = clamp(localY, -halfHeight, halfHeight);
    const gapX = localX - edgeX;
    const gapY = localY - edgeY;
    const distance = Math.hypot(gapX, gapY);
    if (distance >= radius) return;

    let nx, ny, depth;
    if (distance > .001) {
      nx = gapX / distance;
      ny = gapY / distance;
      depth = radius - distance;
    } else {
      const toX = halfWidth - Math.abs(localX);
      const toY = halfHeight - Math.abs(localY);
      nx = toX < toY ? Math.sign(localX) || 1 : 0;
      ny = toX < toY ? 0 : Math.sign(localY) || 1;
      depth = radius + Math.min(toX, toY);
    }
    return { x: nx * cos - ny * sin, y: nx * sin + ny * cos, depth,
      armX: edgeX * cos - edgeY * sin, armY: edgeX * sin + edgeY * cos };
  }

  function letterRadius(letter, x, y) {
    return Math.abs(letter.cos * x + letter.sin * y) * letter.halfWidth +
      Math.abs(-letter.sin * x + letter.cos * y) * letter.halfHeight;
  }

  function letterOverlap(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let best;
    for (const [x, y] of [[a.cos, a.sin], [-a.sin, a.cos], [b.cos, b.sin], [-b.sin, b.cos]]) {
      const offset = dx * x + dy * y;
      const depth = letterRadius(a, x, y) + letterRadius(b, x, y) - Math.abs(offset);
      if (depth <= 0) return;
      if (!best || depth < best.depth) {
        const sign = Math.sign(offset) || 1;
        best = { x: x * sign, y: y * sign, depth };
      }
    }
    return best;
  }

  function settleLetterPairs(letters) {
    for (let i = 0; i < letters.length; i += 1) {
      for (let j = i + 1; j < letters.length; j += 1) {
        const a = letters[i];
        const b = letters[j];
        if (a.disabled || b.disabled || (!a.moving && !b.moving)) continue;
        const hit = letterOverlap(a, b);
        if (!hit) continue;
        const { x, y, depth } = hit;
        const left = a.mass / (a.mass + b.mass);
        const right = 1 - left;
        a.x -= x * depth * left;
        a.y -= y * depth * left;
        b.x += x * depth * right;
        b.y += y * depth * right;
        const closing = (a.vx - b.vx) * x + (a.vy - b.vy) * y;
        if (closing > 0) {
          const transfer = closing * 1.21;
          a.vx -= x * transfer * left;
          a.vy -= y * transfer * left;
          b.vx += x * transfer * right;
          b.vy += y * transfer * right;
          a.spin += y * transfer * .013;
          b.spin -= y * transfer * .013;
        }
        a.moving = b.moving = true;
      }
    }
  }

  function createFigurePhysics() {
    const points = Object.fromEntries(Object.entries(joints).map(([name, rest]) => [
      name, { rest, mass: core.includes(name) ? .47 : name === "headCenter" ? .66 : 1.15 }
    ]));
    const rods = links.map(([from, to]) => {
      const a = points[from];
      const b = points[to];
      return { a, b, length: Math.hypot(b.rest[0] - a.rest[0], b.rest[1] - a.rest[1]) };
    });
    const angles = hinges.map(([a, b, c, min, max]) => ({ a: points[a], b: points[b], c: points[c], min, max }));
    const colliders = colliderLayout.map(([a, b, fraction, radius]) =>
      ({ ...span(points[a], points[b], fraction), radius }));
    let view;
    let letters = [];
    let grip = null;
    let active = false;
    let impact = 0;
    let resting = 0;
    let contactFloor = false;

    function resetLetter(letter) {
      letter.x = letter.restX;
      letter.y = letter.restY;
      letter.angle = letter.spin = letter.vx = letter.vy = letter.sin = 0;
      letter.cos = 1;
      letter.moving = false;
    }

    function reset() {
      active = false;
      grip = null;
      resting = impact = 0;
      if (!view) return;
      for (const point of Object.values(points)) {
        point.x = point.oldX = view.left + point.rest[0] * view.scale;
        point.y = point.oldY = view.top + point.rest[1] * view.scale;
      }
      for (const letter of letters) resetLetter(letter);
    }

    function configure(layout, wordmark) {
      view = layout;
      letters = wordmark;
      reset();
    }

    function transform(name, parent) {
      const [from, to] = segments[name];
      const a = points[from];
      const b = points[to];
      const [x, y] = a.rest;
      const restAngle = Math.atan2(b.rest[1] - y, b.rest[0] - x);
      const angle = direction(a, b) - restAngle;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const pinX = parent ? parent.cos * x - parent.sin * y + parent.x : (a.x - view.left) / view.scale;
      const pinY = parent ? parent.sin * x + parent.cos * y + parent.y : (a.y - view.top) / view.scale;
      return { cos, sin, x: pinX - cos * x + sin * y, y: pinY - sin * x - cos * y };
    }

    function pose() {
      const body = transform("body");
      const output = { body, head: transform("head", body) };
      for (const { bones } of limbs) {
        let parent = body;
        for (const name of bones) {
          parent = transform(name, parent);
          output[name] = parent;
        }
      }
      return output;
    }

    function grab(bone, source, x, y) {
      const [from, to] = segments[bone];
      const a = points[from];
      const b = points[to];
      const dx = b.rest[0] - a.rest[0];
      const dy = b.rest[1] - a.rest[1];
      const along = ((source[0] - a.rest[0]) * dx + (source[1] - a.rest[1]) * dy) / (dx ** 2 + dy ** 2);
      grip = { ...span(a, b, clamp(along, .06, .96)), bone, x, y };
      const [centerX, centerY] = center(grip);
      grip.offsetX = centerX - x;
      grip.offsetY = centerY - y;
      active = true;
      resting = 0;
    }

    function moveGrip(x, y) {
      if (!grip) return;
      grip.x = x;
      grip.y = y;
    }

    function release(vx, vy) {
      if (!grip) return;
      grip = null;
      const throwX = clamp(vx * .27, -820, 820);
      const throwY = clamp(vy * .32, -980, 980);
      for (const p of Object.values(points)) {
        p.oldX = p.x - clamp((p.x - p.oldX) * .52 + throwX * stepSeconds, -15, 15);
        p.oldY = p.y - clamp((p.y - p.oldY) * .72 + throwY * stepSeconds, -19, 19);
      }
    }

    function toss() {
      active = true;
      resting = 0;
      const body = points.pelvis;
      const wordmark = letters.filter(letter => letter.wordmark);
      const middle = wordmark.reduce((sum, letter) => sum + letter.restX, 0) / Math.max(wordmark.length, 1);
      const horizontal = body.x >= middle ? -920 : 800;
      for (const p of Object.values(points)) {
        const upper = (p.rest[1] - joints.pelvis[1]) / 850;
        p.oldX = p.x - (horizontal + upper * 150) * stepSeconds;
        p.oldY = p.y - (upper * 180 - 90) * stepSeconds;
      }
    }

    function integrateBody() {
      for (const p of Object.values(points)) {
        const dx = clamp((p.x - p.oldX) * .994, -23, 23);
        const dy = clamp((p.y - p.oldY) * .994, -23, 23);
        p.oldX = p.x;
        p.oldY = p.y;
        p.x += dx;
        p.y += dy + 1540 * stepSeconds ** 2;
      }
    }

    function solveJoints() {
      for (const { a, b, length } of rods) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.hypot(dx, dy) || .001;
        const error = (distance - length * view.scale) / (distance * (a.mass + b.mass));
        a.x += dx * error * a.mass;
        a.y += dy * error * a.mass;
        b.x -= dx * error * b.mass;
        b.y -= dy * error * b.mass;
      }
      for (const { a, b, c, min, max } of angles) {
        const parent = direction(a, b);
        const angle = angleDifference(direction(b, c) - parent);
        const constrained = clamp(angle, min, max);
        if (angle === constrained) continue;
        const length = Math.hypot(c.x - b.x, c.y - b.y);
        const turn = parent + constrained;
        const dx = (b.x + Math.cos(turn) * length - c.x) * .65;
        const dy = (b.y + Math.sin(turn) * length - c.y) * .65;
        c.x += dx;
        c.y += dy;
        b.x -= dx * .17;
        b.y -= dy * .17;
      }
    }

    function uprightHead() {
      const { neck, pelvis, headCenter } = points;
      const lean = angleDifference(direction(pelvis, neck) + Math.PI / 2);
      const current = direction(neck, headCenter);
      const target = -Math.PI / 2 + clamp(lean * .48, -1.13, 1.13);
      const turn = current + angleDifference(target - current) * (grip?.bone === "head" ? .013 : .12);
      const length = Math.hypot(headCenter.x - neck.x, headCenter.y - neck.y);
      headCenter.x = neck.x + Math.cos(turn) * length;
      headCenter.y = neck.y + Math.sin(turn) * length;
    }

    function pinGrip() {
      if (!grip) return;
      const [x, y] = center(grip);
      const dx = grip.x + grip.offsetX - x;
      const dy = grip.y + grip.offsetY - y;
      const pull = Math.min(.88, 64 / Math.max(Math.hypot(dx, dy), 1));
      project(grip, dx * pull, dy * pull, false);
    }

    function keepBodyOnScreen() {
      for (const collider of colliders) {
        const [x, y] = center(collider);
        const radius = collider.radius * view.scale;
        const minX = radius + 3;
        const maxX = view.width - radius - 3;
        const minY = radius + 3;
        const maxY = view.height - radius - 3;
        const dx = clamp(x, minX, maxX) - x;
        const dy = clamp(y, minY, maxY) - y;
        const floor = y >= maxY - .25;
        contactFloor ||= floor;
        if (!dx && !dy) continue;
        const [vx, vy] = velocity(collider);
        project(collider, dx, dy, true);
        if (dx * vx < 0) accelerate(collider, -vx * 1.24, 0);
        if (dy * vy < 0) accelerate(collider, floor ? -vx * .25 : 0, -vy * (floor ? 1.08 : 1.19));
        impact = Math.max(impact, Math.abs(dx ? vx : vy));
      }
    }

    function bumpLetters() {
      for (const collider of colliders) {
        for (const letter of letters) {
          if (letter.disabled) continue;
          const [x, y] = center(collider);
          const radius = collider.radius * view.scale;
          if (Math.abs(x - letter.x) > radius + letter.range ||
              Math.abs(y - letter.y) > radius + letter.range) continue;
          const hit = circleAgainstLetter(x, y, radius, letter);
          if (!hit) continue;
          const [vx, vy] = velocity(collider);
          const relativeX = vx - letter.vx;
          const relativeY = vy - letter.vy;
          const closing = Math.max(0, -(relativeX * hit.x + relativeY * hit.y));
          const total = collider.weight + letter.mass;
          const part = collider.weight / total;
          const correction = Math.min(hit.depth * .74, radius);
          project(collider, hit.x * correction * part, hit.y * correction * part, true);
          letter.x -= hit.x * correction * (1 - part);
          letter.y -= hit.y * correction * (1 - part);
          const impulse = (closing * 1.18 + Math.min(96, hit.depth * 5)) / total;
          accelerate(collider, hit.x * impulse * collider.weight, hit.y * impulse * collider.weight);
          letter.vx -= hit.x * impulse * letter.mass;
          letter.vy -= hit.y * impulse * letter.mass;

          const tangent = clamp(relativeX * -hit.y + relativeY * hit.x, -600, 600) * .13;
          const liftX = -hit.x * impulse * letter.mass - hit.y * tangent;
          const liftY = -hit.y * impulse * letter.mass + hit.x * tangent;
          letter.spin += (hit.armX * liftY - hit.armY * liftX) / (letter.range ** 2 * .58);
          letter.moving = true;
          impact = Math.max(impact, closing);
        }
      }
    }

    function animateLetters() {
      for (const letter of letters) {
        if (!letter.moving || letter.disabled) continue;
        letter.vx = clamp(letter.vx * .981, -1520, 1520);
        letter.vy = clamp(letter.vy * .981, -1520, 1520);
        letter.spin = clamp(letter.spin * .970, -8.8, 8.8);
        letter.x += letter.vx * stepSeconds;
        letter.y += letter.vy * stepSeconds;
        letter.angle += letter.spin * stepSeconds;
        letter.cos = Math.cos(letter.angle);
        letter.sin = Math.sin(letter.angle);
        const edgeX = letterRadius(letter, 1, 0) + 3;
        const edgeY = letterRadius(letter, 0, 1) + 3;
        const insideX = clamp(letter.x, edgeX, view.width - edgeX);
        const insideY = clamp(letter.y, edgeY, view.height - edgeY);
        if (insideX !== letter.x) letter.vx *= -.31;
        if (insideY !== letter.y) letter.vy *= -.31;
        letter.x = insideX;
        letter.y = insideY;
        if (Math.abs(letter.vx) < .35) letter.vx = 0;
        if (Math.abs(letter.vy) < .35) letter.vy = 0;
        if (Math.abs(letter.spin) < .009) letter.spin = 0;
      }
      settleLetterPairs(letters);
    }

    function step() {
      if (active) {
        contactFloor = false;
        integrateBody();
        pinGrip();
        for (let i = 0; i < 10; i += 1) {
          solveJoints();
          if (i === 4 || i === 8) uprightHead();
          if (i === 3 || i === 7) bumpLetters();
          keepBodyOnScreen();
          if (i < 9) pinGrip();
        }
        const slow = Object.values(points).every(p => Math.hypot(p.x - p.oldX, p.y - p.oldY) < .28);
        resting = !grip && contactFloor && slow ? resting + 1 : 0;
        if (resting > 85) active = false;
      }
      animateLetters();
    }

    function takeImpact() {
      const strength = impact;
      impact = 0;
      return strength;
    }

    return { configure, reset, pose, grab, moveGrip, release, toss, step, takeImpact,
      resetLetter, get letters() { return letters; } };
  }

  return { createFigurePhysics, joints, limbs, stepSeconds };
})();
