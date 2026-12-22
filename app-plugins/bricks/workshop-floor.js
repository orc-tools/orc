import { depth, floorPeriod, floorPhase, stud } from './model-space.js';

const mod = (a, b) => ((a % b) + b) % b;

function tileColors(dark) {
  return dark
    ? {
        deck: '#262d38',
        deckHi: '#3d4758',
        deckLo: '#11151d',
        walk: '#323a46',
        walkHi: '#4a5566',
        walkLo: '#161b23',
        plaza: '#2d3746',
        plazaHi: '#47556b',
        plazaLo: '#141922',
        blueprint: '#1e3552',
        blueprintHi: '#385d8c',
        blueprintLo: '#0f1d2f',
        cafeA: '#4b382b',
        cafeB: '#332820',
        cafeHi: '#6b5341',
        cafeLo: '#1d1510',
        hazardA: '#c69918',
        hazardB: '#232832',
        runway: '#2a333f',
        runwayStripe: '#d9ccb2',
        seam: '#0d111899',
        hoverFill: '#4fa8ff38',
        hoverEdge: '#7bc4ff',
        hoverShadow: '#0b182a88',
      }
    : {
        deck: '#c9cfd8',
        deckHi: '#e4e8ee',
        deckLo: '#8b95a5',
        walk: '#bcc3cd',
        walkHi: '#dde2e8',
        walkLo: '#7e8897',
        plaza: '#c4cbd6',
        plazaHi: '#e3e8ef',
        plazaLo: '#8791a0',
        blueprint: '#adc7e4',
        blueprintHi: '#cfe1f5',
        blueprintLo: '#6a89ad',
        cafeA: '#c99f77',
        cafeB: '#dfd3be',
        cafeHi: '#efe6d6',
        cafeLo: '#8b6d50',
        hazardA: '#d9a416',
        hazardB: '#333b48',
        runway: '#9aa4b2',
        runwayStripe: '#f2efe7',
        seam: '#4b556355',
        hoverFill: '#17588b2e',
        hoverEdge: '#17588b',
        hoverShadow: '#17588b44',
      };
}

function isDarkMode() {
  const explicit = document.documentElement.getAttribute('data-theme');
  if (explicit === 'dark') return true;
  if (explicit === 'light') return false;
  return matchMedia('(prefers-color-scheme: dark)').matches;
}

// Flatten the photographed studs into a pane-sized image and draw grid-locked
// smooth LEGO tiles and bay markings on the exact same lens. A single 3D CSS
// plane large enough for the full workshop loses tiles in system WebKit.
export function workshopFloor(horizon) {
  const ground = document.createElement('span');
  ground.className = 'bricks-floor';
  horizon.append(ground);
  const picture = document.createElement('canvas');
  picture.className = 'bricks-floor-photo';
  horizon.append(picture);
  const ctx = picture.getContext('2d');
  let view, source, patterns = [], scheduled = 0, lastPaint;

  function paints(image) {
    const levels = [];
    // Prefilter the studs before a distant row becomes only a few pixels high.
    for (let d = 1; d <= 8; d *= 2) {
      const tile = document.createElement('canvas');
      tile.width = Math.round(image.naturalWidth / d);
      tile.height = Math.round(image.naturalHeight / d);
      const stamp = tile.getContext('2d');
      stamp.imageSmoothingQuality = 'high';
      stamp.drawImage(image, 0, 0, tile.width, tile.height);
      levels.push({ pattern: ctx.createPattern(tile, 'repeat'), width: tile.width, height: tile.height });
    }
    return levels;
  }

  function quad(project, x0, z0, x1, z1) {
    const a = project(x0, z0), b = project(x1, z0);
    const c = project(x1, z1), d = project(x0, z1);
    return [a, b, c, d];
  }

  function drawTileRect(project, x, z, w, d, fill, hi, lo, edgeThickness = .12) {
    // Each stud spans [ix - .5, ix + .5] around integer center ix.
    const x0 = x - .5, z0 = z - .5, x1 = x + w - .5, z1 = z + d - .5;
    const pts = quad(project, x0, z0, x1, z1);
    const [a, b, c, dPt] = pts;
    // Soft contact shadow directly under the plate's front lip.
    const dropC = edgeThickness * stud * c.s * c.ry;
    const dropD = edgeThickness * stud * dPt.s * dPt.ry;
    const sh = Math.max(1.2, c.s * 2.1) * c.ry;
    ctx.beginPath();
    ctx.moveTo(dPt.x, dPt.y + dropD);
    ctx.lineTo(c.x, c.y + dropC);
    ctx.lineTo(c.x, c.y + dropC + sh);
    ctx.lineTo(dPt.x, dPt.y + dropD + sh);
    ctx.closePath();
    ctx.fillStyle = '#070a102e';
    ctx.fill();

    // Slight front-lip thickness makes smooth tiles read as real 1-plate layers.
    ctx.beginPath();
    ctx.moveTo(dPt.x, dPt.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(c.x, c.y + dropC);
    ctx.lineTo(dPt.x, dPt.y + dropD);
    ctx.closePath();
    ctx.fillStyle = lo;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(dPt.x, dPt.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.strokeStyle = hi;
    ctx.lineWidth = Math.max(.75, c.s * .9);
    ctx.beginPath();
    ctx.moveTo(dPt.x, dPt.y);
    ctx.lineTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.strokeStyle = lo;
    ctx.lineWidth = Math.max(.6, c.s * .75);
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(dPt.x, dPt.y);
    ctx.stroke();
  }

  function drawTiles(tiles, project, dark, hoverTile) {
    if ((!tiles || !tiles.length) && !hoverTile) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const pal = tileColors(dark);
    if (tiles) {
      for (const t of tiles) {
        if (t.kind === 'walk') {
          for (let iz = t.z; iz < t.z + t.d; iz += 2) {
            for (let ix = t.x; ix < t.x + t.w; ix += 2) {
              const tw = Math.min(2, t.x + t.w - ix);
              const td = Math.min(2, t.z + t.d - iz);
              drawTileRect(project, ix, iz, tw, td, pal.walk, pal.walkHi, pal.walkLo);
            }
          }
        } else if (t.kind === 'deck') {
          drawTileRect(project, t.x, t.z, t.w, t.d, pal.deck, pal.deckHi, pal.deckLo, .14);
          ctx.strokeStyle = pal.seam;
          ctx.lineWidth = .75;
          for (let ix = t.x + 2; ix < t.x + t.w; ix += 2) {
            const p0 = project(ix - .5, t.z - .5), p1 = project(ix - .5, t.z + t.d - .5);
            ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
          }
          for (let iz = t.z + 2; iz < t.z + t.d; iz += 2) {
            const p0 = project(t.x - .5, iz - .5), p1 = project(t.x + t.w - .5, iz - .5);
            ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
          }
        } else if (t.kind === 'plaza') {
          for (let iz = t.z; iz < t.z + t.d; iz += 2) {
            for (let ix = t.x; ix < t.x + t.w; ix += 2) {
              const tw = Math.min(2, t.x + t.w - ix);
              const td = Math.min(2, t.z + t.d - iz);
              const alt = ((ix - t.x) / 2 + (iz - t.z) / 2) % 2 === 0;
              drawTileRect(project, ix, iz, tw, td, alt ? pal.plaza : pal.deck, pal.plazaHi, pal.plazaLo);
            }
          }
        } else if (t.kind === 'blueprint') {
          drawTileRect(project, t.x, t.z, t.w, t.d, pal.blueprint, pal.blueprintHi, pal.blueprintLo, .11);
        } else if (t.kind === 'cafe') {
          for (let iz = t.z; iz < t.z + t.d; iz++) {
            for (let ix = t.x; ix < t.x + t.w; ix++) {
              const alt = (ix + iz) & 1;
              drawTileRect(project, ix, iz, 1, 1, alt ? pal.cafeA : pal.cafeB, pal.cafeHi, pal.cafeLo, .11);
            }
          }
        } else if (t.kind === 'hazard') {
          for (let iz = t.z; iz < t.z + t.d; iz++) {
            for (let ix = t.x; ix < t.x + t.w; ix++) {
              const stripe = ((ix + iz) & 1) === 0;
              drawTileRect(project, ix, iz, 1, 1, stripe ? pal.hazardA : pal.hazardB,
                stripe ? '#f7d15c' : pal.walkHi, pal.walkLo, .12);
            }
          }
        } else if (t.kind === 'runway') {
          drawTileRect(project, t.x, t.z, t.w, t.d, pal.runway, pal.walkHi, pal.walkLo, .11);
          const midZ = t.z + Math.floor(t.d / 2);
          for (let ix = t.x + 1; ix < t.x + t.w - 1; ix += 2) {
            drawTileRect(project, ix, midZ, 1, 1, pal.runwayStripe, '#ffffff88', pal.walkLo, .02);
          }
        }
      }
    }
    if (hoverTile) {
      const { x, z, w, d } = hoverTile;
      const pts = quad(project, x - .5, z - .5, x + w - .5, z + d - .5);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.closePath();
      ctx.fillStyle = pal.hoverFill;
      ctx.fill();
      ctx.strokeStyle = pal.hoverShadow;
      ctx.lineWidth = Math.max(3, pts[2].s * 3.4);
      ctx.stroke();
      ctx.strokeStyle = pal.hoverEdge;
      ctx.lineWidth = Math.max(1.5, pts[2].s * 1.9);
      ctx.stroke();
    }
  }

  function draw() {
    scheduled = 0;
    if (!view || !ctx) return;
    const url = getComputedStyle(ground).backgroundImage.match(/^url\("([^"]+)"\)$/)?.[1];
    if (!url) return;
    if (source?.src !== url) {
      const image = new Image();
      source = image;
      patterns = [];
      picture.hidden = true;
      image.onload = () => {
        if (source !== image) return;
        patterns = paints(image);
        lastPaint = undefined;
        schedule();
      };
      image.src = url;
      return;
    }
    if (!patterns.length) return;
    const { left, width, height, zoom, back, backY, distance, lens, tiles, hoverTile } = view;
    const dark = isDarkMode();
    const density = Math.min(window.devicePixelRatio || 1, 1.5, 2200 / (width * zoom), 1700 / (height * zoom));
    const w = Math.max(1, Math.ceil(width * zoom * density)), h = Math.max(1, Math.ceil(height * zoom * density));
    const hoverKey = hoverTile ? `${hoverTile.x},${hoverTile.z},${hoverTile.w},${hoverTile.d}` : '';
    const tileKey = tiles ? tiles.map(t => `${t.kind}:${t.x},${t.z},${t.w},${t.d}`).join(';') : '';
    const signature = [left, width, height, back, backY, distance, w, h, dark ? 1 : 0, tileKey, hoverKey].join('/');
    if (signature === lastPaint) return;
    lastPaint = signature;
    picture.width = w;
    picture.height = h;
    picture.style.left = left + 'px';
    picture.style.width = width + 'px';
    picture.style.height = height + 'px';
    const rx = w / width, ry = h / height, period = floorPeriod * stud;
    const band = Math.max(1, Math.round(density));
    for (let row = 0; row < h; row += band) {
      const y = (row + band / 2) / ry;
      const perspective = 1 + y / distance;
      const scale = back * perspective;
      const across = period * scale * rx;
      const level = patterns.find(p => p.width <= across * 1.7) || patterns[patterns.length - 1];
      const sx = across / level.width, sy = period * depth * scale * scale * ry / level.height;
      // Lock stud centers to exact integer world (x, z) coordinates across every zoom.
      const tx = mod(-left * rx - floorPhase.x * scale * stud * rx, across);
      const worldZ = (lens / (depth * stud)) * (1 - 1 / scale);
      const phase = mod(worldZ + floorPhase.y, floorPeriod) / floorPeriod;
      const ty = row + band / 2 - phase * level.height * sy;
      // Set the context transform. WebKit caches a repeating pattern's own
      // transform across draws, which would freeze the pitch between mip levels.
      ctx.setTransform(sx, 0, 0, sy, tx, ty);
      ctx.fillStyle = level.pattern;
      ctx.fillRect(-tx / sx, (row - ty) / sy, w / sx, band / sy);
    }
    const project = (x, z) => {
      const s = lens / (lens - z * depth * stud);
      return {
        x: (x * stud * s - left) * rx,
        y: (z * depth * stud * s - backY) * ry,
        s,
        ry,
      };
    };
    drawTiles(tiles, project, dark, hoverTile);
    picture.hidden = false;
  }

  function schedule() {
    if (!scheduled) scheduled = requestAnimationFrame(draw);
  }
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  scheme.addEventListener('change', schedule);
  const theme = new MutationObserver(schedule);
  theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return {
    frame(next) { view = next; schedule(); },
    dispose() {
      theme.disconnect();
      scheme.removeEventListener('change', schedule);
      cancelAnimationFrame(scheduled);
      if (source) source.onload = null;
      source = null;
    },
  };
}
