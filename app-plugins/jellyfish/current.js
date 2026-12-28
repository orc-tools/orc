// A look up at the surface from Chat. Unlike Home this needs neither WebGPU
// nor a full-screen simulation. Draw just three panes: the header and the two
// margins Orc leaves outside the conversation, in one set of water coordinates.
import { daylight } from '/theme-kit/4/world.js';

const vertex = `#version 300 es
uniform vec2 size;
uniform float top, side;
out vec2 at;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  if (gl_InstanceID == 0) at = corner * vec2(size.x, top);
  else at = vec2(gl_InstanceID == 1 ? 0. : size.x - side, top) + corner * vec2(side, size.y - top);
  gl_Position = vec4(at / size * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform vec2 size;
uniform float top, side, time, day, shallows;
uniform sampler2D ceiling, pacific, striped, moon;
in vec2 at;
out vec4 pixel;

// The same swell and cross waves as the Bloom. Frame the sun just to the
// left of the run tools. The light below it fans out and slows with depth.
vec3 water(vec2 uv) {
  float x = (uv.x + .19 * uv.y) / (1. + .38 * uv.y);
  x += .013 * sin(x * 21. + time * .41) + .004 * sin(x * 59. - time * .58);
  float wide = .5 + .5 * sin(72. * x - time * .5 + cos(47. * x + time * .38));
  float fine = .5 + .5 * sin(284. * x + time * .42 + 2. * cos(x * 123. - time * .52));
  float beams = wide * wide * (.26 + .56 * fine) + .14 * fine * fine;
  vec3 deep = mix(vec3(.005, .042, .098), vec3(.032, .35, .63), day);
  deep += (vec3(.004, .24, .34) + day * vec3(.08, .24, .12)) * exp(-uv.y * 2.8);
  deep += vec3(.24, .63, .79) * beams * exp(-uv.y * 3.7);

  vec2 q = vec2(.354 + .628 * uv.x, .055 + at.y / clamp(size.y * .39, 280., 475.));
  if (q.y >= .97) return deep;
  float a = dot(q, vec2(21., 13.)) + time * .91;
  float b = dot(q, vec2(-49., 28.)) + time * 1.19 + sin(a);
  float c = dot(q, vec2(97., 56.)) - time * 1.75 + cos(b);
  float d = dot(q, vec2(-201., 119.)) + time * 2.43 + 1.4 * sin(c);
  vec2 slope = vec2(sin(a) + .48 * cos(b) + .16 * sin(c), cos(a) + .46 * sin(b) + .17 * sin(c) + .07 * cos(d));
  vec2 bend = slope * vec2(.009, .016) * (1. - smoothstep(.26, .68, q.y));
  vec3 sky = texture(ceiling, q + bend).rgb;
  vec3 back = texture(ceiling, q - bend * .7).rgb;
  float glint = smoothstep(.52, .96, back.g) * smoothstep(.2, 1., cos(c + slope.x * 3. + .6 * sin(d)));
  vec3 light = sky * (.92 + .10 * sin(b) + .07 * cos(c)) + back * glint * .55;
  light = mix(light * vec3(.70, .94, 1.), vec3(.23, .55, .70) + light * vec3(.84, .55, .40), day);
  return mix(light, deep, smoothstep(.29, .97, q.y));
}

// The rim closes first and the bell jets up. Each fold feels the push a
// little later than the one above it; the thin outer threads lag the most.
void swim(inout vec3 sea, sampler2D animal, vec3 tint, vec2 p, float beat, float center) {
  p.y += .14 * sin(beat - 1.57) + .21 * sin(.39 * beat);
  p.x += .05 * sin(.56 * beat) + p.y * .12 * sin(.42 * beat);
  if (abs(p.x) > 1.2 || p.y < -1. || p.y > 2.) return;
  float trail = smoothstep(.0, 1.5, p.y);
  float lag = max(p.y, 0.) * 4.2 + abs(p.x) * 1.6;
  float jet = max(0., sin(beat - lag * .52));
  jet *= jet;
  vec2 q = p;
  q.x += trail * (.103 * sin(beat - lag) + .043 * cos(beat * 1.51 - lag * 1.9 + p.x * 7.));
  q.y += .035 * trail * sin(beat * 1.3 - lag * 1.5 - p.x * 6.);
  q.x /= 1. - .19 * jet * (1. - trail);
  q.y /= 1. + .12 * jet * (1. - trail) + .30 * smoothstep(.1, 1.6, p.y);
  q += vec2(center, .25);
  q.y /= 1.5;
  // Keep the mipmap's last texel from running out along the whole margin.
  vec2 edge = min(q, 1. - q);
  vec4 paint = texture(animal, q) * smoothstep(0., .009, min(edge.x, edge.y));
  float halo = exp(-dot(p * vec2(1., 1.36), p * vec2(1., 1.36)) * 4.);
  sea += tint * halo * (.22 + .15 * jet);
  float sun = .5 + .5 * sin(9. * p.x + 4. * p.y + beat + 1.8 * cos(6. * p.x - beat));
  vec3 lit = paint.rgb * (.88 + .21 * sun + .09 * jet) + tint * paint.a * (.05 + .10 * jet);
  sea += lit - sea * paint.a * .86;
}

// Further back, moon jellies turn their glassy discs towards the light.
vec3 disc(vec2 p, float beat) {
  if (dot(p, p) > 3.) return vec3(0.);
  p += vec2(.12 * sin(.51 * beat), .22 * sin(.38 * beat) - .14 * cos(beat));
  float angle = .53 * sin(beat * .3);
  p = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * p;
  p *= vec2(1., 1.17 + .2 * cos(.47 * beat)) * (1. + .18 * max(0., sin(beat)));
  float r = dot(p, p);
  vec3 ink = texture(moon, vec2(.685, .435) + p * vec2(.45, .8)).rgb * (1. - smoothstep(.36, .64, r));
  return ink * vec3(.78, 1., 1.14) + vec3(.04, .075, .13) * exp(-r * 4.);
}

// Suspended plankton at two distances, carried up and across the shafts.
float plankton(vec2 p, float t) {
  p += vec2(.16 * sin(t + p.y * .46), t);
  vec2 cell = floor(p);
  vec3 h = fract(cell.xyx * vec3(.1031, .11369, .13787));
  h += dot(h, h.yzx + 33.33);
  vec3 seed = fract((h.xxy + h.yzz) * h.zyx);
  vec2 d = fract(p) - (.12 + seed.xy * .76);
  float r = dot(d, d) / (.25 + seed.z * seed.z);
  return (.7 + .3 * sin(42. * seed.x + t * 5.)) * (.5 * exp(-r * 1700.) + .08 * exp(-r * 160.));
}

void main() {
  vec3 sea = water(at / size);
  vec3 ice = vec3(.24, .58, 1.), coral = vec3(1., .39, .12);
  if (at.y >= top && side > 0.) {
    bool right = at.x > size.x * .5;
    vec2 p = vec2(right ? size.x - at.x : at.x, at.y - top);
    float h = size.y - top, w = min(min(side * 1.01, h * .26), 330.);
    if (right) {
      sea += .66 * disc((p - vec2(side * .43, h * .81)) / (w * .38), time * 1.83 + 2.);
      swim(sea, pacific, coral, (p - vec2(side * .47, h * .24)) / w, time * 1.44 + .25, .46);
    } else {
      sea += .58 * disc((p - vec2(side * .32, h * .235)) / (w * .29), time * 1.54 + 5.);
      sea += .34 * disc((p - vec2(side * .61, h * .30)) / (w * .16), time * 1.67);
      swim(sea, striped, ice, (p - vec2(side * .46, h * .57)) / (w * .85), time * 1.32 + 4.2, .56);
    }
    sea += vec3(.61, .91, 1.) * (plankton(at / 56., time * .115) + .5 * plankton(at / 31., time * .082));
  } else if (shallows > 0.) {
    vec2 p = at - vec2(shallows + 12. * sin(.32 * time), top - 23.);
    swim(sea, pacific, coral, mat2(.39, -.92, .92, .39) * p / 32., time * 1.7, .46);
  }
  pixel = vec4(sea, 1.);
}`;

async function surface(canvas) {
  const names = ['ceiling', 'pacific', 'striped', 'moon'];
  const pictures = await Promise.all(names.map(async name => {
    const image = new Image();
    image.src = new URL(name === 'moon' ? 'moon-jelly.webp' : `${name}.webp`, import.meta.url);
    await image.decode();
    return image;
  }));
  if (!canvas.isConnected) return;
  const gl = canvas.getContext('webgl2', { powerPreference: 'low-power', antialias: false, depth: false });
  if (!gl) return;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const software = info && /swiftshader|llvmpipe|softpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const location = name => gl.getUniformLocation(program, name);
  const size = location('size'), top = location('top'), side = location('side'), shallows = location('shallows');
  const time = location('time'), day = location('day');
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  pictures.forEach((image, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(location(names[i]), i);
  });
  return {
    resize(width, height, header, margin, small) {
      const scale = Math.min(devicePixelRatio, software ? 1 : 1.5);
      canvas.width = Math.round(width * scale);
      // Without margins the header alone needs a backing store. The surface
      // still has the same perspective, so opening a diff doesn't stretch it.
      const tall = margin ? height : header;
      canvas.height = Math.round(tall * scale);
      canvas.style.height = `${tall}px`;
      const full = Math.round(height * scale);
      gl.viewport(0, canvas.height - full, canvas.width, full);
      gl.uniform2f(size, width, height);
      gl.uniform1f(top, header);
      gl.uniform1f(side, margin);
      gl.uniform1f(shallows, small);
    },
    draw(seconds) {
      gl.uniform1f(day, daylight());
      gl.uniform1f(time, seconds);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 3);
    },
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

export function lightChannel() {
  const head = document.getElementById('head'), bar = document.getElementById('tabbar'), tabs = document.getElementById('tabs');
  if (!head || !bar || !tabs) return;
  const layer = document.createElement('div');
  layer.className = 'jellyfish-current';
  layer.setAttribute('aria-hidden', 'true');
  head.before(layer);
  let canvas, ocean, frame, last = 0;
  function tick(now) {
    if (now - last >= 1000 / 24) {
      last = now;
      ocean.draw(now / 1000);
    }
    frame = requestAnimationFrame(tick);
  }
  async function fit() {
    cancelAnimationFrame(frame);
    const { clientWidth: width, clientHeight: height } = layer;
    if (!width || !height) {
      ocean?.dispose();
      canvas?.remove();
      canvas = ocean = null;
      return;
    }
    if (document.hidden) return;
    if (!canvas) {
      const sheet = canvas = document.createElement('canvas');
      sheet.addEventListener('webglcontextlost', () => {
        if (sheet !== canvas) return;
        cancelAnimationFrame(frame);
        sheet.classList.remove('jellyfish-live');
        ocean = null;
      }, { once: true });
      layer.append(sheet);
      try {
        const loaded = await surface(sheet);
        if (sheet !== canvas || !loaded) return;
        ocean = loaded;
        fit();
      } catch (error) {
        // The same stills as reduced motion remain if the graphics chip or an image fails.
        console.warn('Jellyfish: keeping the still water', error);
      }
      return;
    }
    if (!ocean) return;
    const chat = document.querySelector('#content > .chat');
    const header = chat.getBoundingClientRect().top - layer.getBoundingClientRect().top;
    const margin = chat.querySelector('.chat-body')?.offsetLeft || 0;
    // If there are no margins, let a young nettle swim in the space between
    // the tabs and the times, never underneath a button or the transcript.
    const end = bar.querySelector('.run-time')?.offsetLeft || bar.querySelector('.chat-turns-nav')?.offsetLeft || width;
    const gap = end - tabs.offsetLeft - tabs.offsetWidth;
    ocean.resize(width, height, header, margin, !margin && gap > 150 ? end - 60 : 0);
    last = -Infinity;
    tick(performance.now());
    canvas.className = 'jellyfish-live';
  }
  // CSS gives the layer a size only in Chat with motion enabled. Observe the
  // chrome rather than the transcript, which can change on every token.
  const bounds = new ResizeObserver(fit);
  for (const el of [layer, head, bar, tabs]) bounds.observe(el);
  document.addEventListener('visibilitychange', fit);
  return () => {
    document.removeEventListener('visibilitychange', fit);
    bounds.disconnect();
    cancelAnimationFrame(frame);
    ocean?.dispose();
    layer.remove();
  };
}
