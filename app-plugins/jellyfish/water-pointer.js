// The pointer of jellyfish.rickbooth.me (src/water-pointer.ts), as it is there:
// a small bell with five threads that trail, and sparks and bubbles off its path.
const strands = [
  { offset: -10, length: 22, width: 1.2 },
  { offset: -5, length: 18, width: 3 },
  { offset: 0, length: 26, width: 1.6 },
  { offset: 5, length: 20, width: 2.6 },
  { offset: 10, length: 24, width: 1.2 },
];
const spacing = 16;
const restingGap = 1.5;
const maxParticles = 56;
function place(x, y, scale) {
  return `translate(${x}px,${y}px) scale(${scale})`;
}

function coords(x, y) {
  return `${x.toFixed(1)},${y.toFixed(1)} `;
}

// Trace both sides of a tapered strand, joining the midpoints with smooth curves.
function ribbon(spine, index, time, width, speed) {
  const strand = strands[index];
  let left = "", right = "";
  let lx = 0, ly = 0, rx = 0, ry = 0;
  for (let i = 0; i < strand.length; i++) {
    const p = spine[i];
    const t = i / (strand.length - 1);
    const wave = Math.sin(t * 8 - time * 4 + index * 1.4) * (3 + speed * 10) * Math.sin(t * Math.PI);
    const offset = strand.offset * width * (1 - t * .62) + wave;
    const radius = strand.width * .5 * (1 - t * .85);
    const cos = Math.cos(p.angle), sin = Math.sin(p.angle);
    const cx = p.x - sin * 6 + cos * offset;
    const cy = p.y + cos * 6 + sin * offset;
    const ax = cx - cos * radius, ay = cy - sin * radius;
    const bx = cx + cos * radius, by = cy + sin * radius;
    if (i === 0) {
      left = "M" + coords(ax, ay);
      right = "L" + coords(bx, by);
    } else {
      left += "Q" + coords(lx, ly) + coords((lx + ax) / 2, (ly + ay) / 2);
      right = "Q" + coords(bx, by) + coords((rx + bx) / 2, (ry + by) / 2) + right;
    }
    lx = ax; ly = ay; rx = bx; ry = by;
  }
  return left + "L" + coords(rx, ry) + right + "Z";
}

export function createWaterPointer() {
  const cursor = document.createElement("div");
  cursor.className = "jellyfish-pointer";
  cursor.setAttribute("aria-hidden", "true");
  cursor.dataset.state = "hidden";
  cursor.innerHTML = `<svg class="jellyfish-trail" aria-hidden="true">
    <g class="jellyfish-threads" fill="url(#jellyfish-trail-light)">
      <g id="jellyfish-filaments">${strands.map(() => "<path/>").join("")}</g>
      <use href="#jellyfish-filaments" stroke="url(#jellyfish-trail-light)" stroke-width="5" opacity=".07"/>
    </g>
    <defs>
      <linearGradient id="jellyfish-trail-light" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#b3aaff" stop-opacity="0"/>
        <stop offset=".32" stop-color="#aeaaff" stop-opacity=".75"/>
        <stop offset=".68" stop-color="currentColor" stop-opacity=".95"/>
        <stop offset="1" stop-color="#ebffff"/>
      </linearGradient>
      <radialGradient id="jellyfish-glow">
        <stop stop-color="currentColor" stop-opacity=".55"/>
        <stop offset="1" stop-color="currentColor" stop-opacity="0"/>
      </radialGradient>
      <g id="jellyfish-spark">
        <circle r="4" fill="url(#jellyfish-glow)"/>
        <circle r="1" fill="#ecffff"/>
      </g>
      <g id="jellyfish-bubble" fill="none">
        <circle r="3" fill="url(#jellyfish-glow)" stroke="currentColor" stroke-width=".65"/>
        <path d="M-2 0Q-2 -2 0 -2" stroke="white" stroke-linecap="round"/>
      </g>
      <g id="jellyfish-ripple" fill="none">
        <ellipse rx="60" ry="42" stroke="#a2f4ff" stroke-width="1.2"/>
        <ellipse rx="50" ry="35" stroke="#ffdcab" stroke-width=".9" stroke-dasharray="76 22"/>
      </g>
    </defs>
    <g class="jellyfish-drift"/>
  </svg>
  <div class="jellyfish-pointer-mark">
    <svg class="jellyfish-bell" viewBox="-24 -24 48 48" aria-hidden="true">
      <defs>
        <radialGradient id="jellyfish-tissue" cy=".8" r=".8">
          <stop stop-color="#113456" stop-opacity=".22"/>
          <stop offset=".72" stop-color="currentColor" stop-opacity=".42"/>
          <stop offset="1" stop-color="#efffff" stop-opacity=".94"/>
        </radialGradient>
      </defs>
      <circle r="24" fill="url(#jellyfish-glow)"/>
      <path d="M-13 5C-13 -16 13 -16 13 5Q10 9 6 6Q0 10 -6 6Q-10 9 -13 5Z"
        fill="url(#jellyfish-tissue)" stroke="#d8fbff" stroke-width=".9"/>
      <g fill="none" stroke-linecap="round" stroke="#eaffff">
        <path d="M-12.8 5Q0 .5 12.8 5M-8 6Q-8 -10 0 -10Q8 -10 8 6" stroke-width=".7" opacity=".64"/>
        <path d="M-9 -5Q-7 -8 -3 -9" stroke-width="1.3"/>
        <path d="M-10 6.5h.2M-5 6h.2M5 6h.2M10 6.5h.2" stroke-width="2"/>
      </g>
    </svg>
  </div>`;
  const mark = cursor.querySelector(".jellyfish-pointer-mark");
  const bell = cursor.querySelector(".jellyfish-bell");
  const threads = cursor.querySelectorAll(".jellyfish-threads path");
  const gradient = cursor.querySelector("linearGradient");
  const drift = cursor.querySelector(".jellyfish-drift");
  const spine = Array.from({ length: Math.max(...strands.map(s => s.length)) }, () => ({ x: 0, y: 0, angle: 0 }));
  let previousTime = 0;
  let speed = 0;
  let distance = 0;

  function emit(shape, frames, duration) {
    const mote = document.createElementNS("http://www.w3.org/2000/svg", "use");
    mote.setAttribute("href", "#jellyfish-" + shape);
    drift.append(mote);
    if (drift.childElementCount > maxParticles) drift.firstElementChild?.remove();
    const animation = mote.animate(frames, { duration, fill: "forwards" });
    animation.onfinish = () => mote.remove();
  }

  function float(shape, x, y, dx, dy, size) {
    emit(shape, [
      { transform: place(x, y, size * .4), opacity: 0 },
      { transform: place(x + dx * .6, y + dy * .6, size), opacity: .96, offset: .24 },
      { transform: place(x + dx, y + dy - 30, size * .6), opacity: 0 },
    ], 600 + Math.random() * 440);
  }

  function ripple(x, y) {
    emit("ripple", [
      { transform: place(x, y, .22), opacity: .96, easing: "ease-out" },
      { transform: place(x, y, 1.3), opacity: 0 },
    ], 730);
    for (let i = 0; i < 14; i++) {
      const angle = i * 2 * Math.PI / 14 + Math.random() * .32;
      const radius = 35 + Math.random() * 52;
      float(i % 3 ? "spark" : "bubble", x, y, Math.cos(angle) * radius,
        Math.sin(angle) * radius * .78, .65 + Math.random() * .72);
    }
  }

  function draw(x, y, now) {
    const dt = Math.max(.001, Math.min((now - previousTime) / 1000, .06));
    if (!previousTime) {
      spine.forEach((point, i) => { point.x = x; point.y = y + i * restingGap; point.angle = 0; });
    }
    previousTime = now;
    const head = spine[0];
    const dx = x - head.x, dy = y - head.y;
    const travel = Math.hypot(dx, dy);
    speed += (Math.min(1, travel / (dt * 850)) - speed) * (1 - Math.exp(-dt * 12));
    // Sample by distance so a quick flick still stirs the water between frames.
    distance = (distance + travel) % spacing;
    for (let d = distance; d < Math.min(travel, spacing * 20); d += spacing) {
      const spread = (Math.random() - .5) * (20 + speed * 56);
      float(Math.random() < .24 ? "bubble" : "spark", x - dx * d / travel, y - dy * d / travel,
        -dy * spread / travel, dx * spread / travel, .5 + Math.random() * .8);
    }
    head.x = x; head.y = y;

    // Each link trails its leader by about 20 ms and hangs down when the water settles.
    const follow = dt / (.02 + dt);
    for (let i = 1; i < spine.length; i++) {
      const p = spine[i], lead = spine[i - 1];
      const vx = (p.x - lead.x) * (1 - follow);
      const vy = (p.y - lead.y) * (1 - follow) + restingGap * follow;
      const limit = Math.min(1, 15 / Math.hypot(vx, vy));
      p.x = lead.x + vx * limit;
      p.y = lead.y + vy * limit;
    }
    const time = now / 1000;
    const heading = Math.atan2(x - spine[3].x, spine[3].y - y);
    const turn = heading - head.angle;
    head.angle += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 21));
    const pulse = Math.sin(time * 3.8) * .075;
    const width = 1 + pulse - speed * .13;
    mark.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    bell.style.transform = `rotate(${head.angle}rad) scale(${width},${1 - pulse + speed * .2})`;
    for (let i = 1; i < spine.length; i++) {
      spine[i].angle += (spine[i - 1].angle - spine[i].angle) * follow;
    }
    const tail = spine[spine.length - 1];
    gradient.setAttribute("x1", String(tail.x));
    gradient.setAttribute("y1", String(tail.y));
    gradient.setAttribute("x2", String(x));
    gradient.setAttribute("y2", String(y));
    threads.forEach((path, index) => {
      path.setAttribute("d", ribbon(spine, index, time, width, speed));
    });
  }

  function reset() {
    previousTime = speed = distance = 0;
    drift.replaceChildren();
  }

  return { cursor, draw, ripple, reset };
}
