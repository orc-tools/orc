import { daylight } from '/theme-kit/4/world.js';

export const lakeSpeed = .75;

const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(uv * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D print;
uniform float time, day;
in vec2 uv;
out vec4 pixel;

// Short cross waves ride a longer swell. Compress them towards the far
// shore so their spacing and the length of each glint grow together.
vec2 slope(float x, float depth) {
  vec2 p = vec2(x * .017, 80. * log(1. + depth * .011));
  float a = sin(dot(p, vec2(.72, .46)) - .87*time + .83*sin(p.x*1.37 + .54*time));
  float b = sin(dot(p, vec2(-1.47, .83)) - 1.18*time + .8*a);
  float c = sin(dot(p, vec2(2.32, 1.62)) + 1.65*time + 1.36*b);
  float d = sin(dot(p, vec2(-4.47, 2.74)) - 2.11*time + 1.25*a + .6*c);
  float e = sin(dot(p, vec2(6.72, 4.5)) + 2.62*time + .8*b + 1.18*d);
  return vec2(.53*a - .43*b + .32*c - .2*d + .14*e,
              .45*a + .36*b + .32*c + .23*d + .16*e);
}

void main() {
  // The canvas covers the bottom 196 rows of the 1536 × 1024 print.
  vec2 p = vec2(mix(307.2, 1536., uv.x), 828. + uv.y * 196.);
  float shore = 828. + 7. * smoothstep(160., 550., abs(p.x - 726.));
  float depth = max(p.y - shore, 0.);
  float near = depth / 196.;
  float bank = 306. + 119.*smoothstep(838., 880., p.y) + 96.*smoothstep(878., 947., p.y);
  float alpha = smoothstep(bank, bank + 64., p.x) * smoothstep(1., 10., depth);

  // Reflect the actual firs, roofs and ridgelines. A small change of
  // slope reaches farther up the valley as the view tilts towards us.
  vec2 n = slope(p.x, depth);
  vec2 ray = vec2(p.x, shore - depth * 1.13) + n * vec2(9., 28.) * (.23 + near);
  ray.y = min(ray.y, shore - 3.);
  vec2 size = vec2(1536., 1024.);
  vec3 hills = textureLod(print, ray / size, 1.05 + near).rgb;
  vec2 trail = p + vec2(n.x * 11., n.y * 1.8) * (.32 + near);
  vec3 ink = textureLod(print, trail / size, .56).rgb;
  vec3 deep = mix(vec3(.012,.17,.28), vec3(.012,.48,.45), day);
  vec3 water = mix(deep, hills, .57 - .19*near);
  water = mix(water, ink, .37);
  water += vec3(.052,.108,.116) * (n.y + .32) * (.57 + day*.43);

  // A thin crest sees the open sky over the ridge. Use its pixel footprint
  // to soften the edge of a glint as the distant waves crowd together.
  float crest = n.y + .25*n.x;
  float edge = max(.075, fwidth(crest) * .42);
  float sky = smoothstep(.9 - edge, .9 + edge, crest);
  water += mix(vec3(.075,.14,.17), vec3(.26,.23,.14), day) * sky;

  // Warm trails from the village windows persist between the darker waves.
  float lamp = smoothstep(.34, .84, ink.r) * (1. - smoothstep(.52, .86, ink.b));
  water = mix(water, ink * 1.16, lamp * (.8 + .18*n.x));

  // Only the facets facing the light catch its core. A wider, softer
  // reflection surrounds the broken streak of sun or moon across the lake.
  float across = (p.x - mix(1324., 1340., day)) / (48. + 60.*near);
  float light = across + .91*n.x;
  float shine = exp(-light*light*3.5 - 7.*n.y*n.y);
  vec3 gold = mix(vec3(1.,.81,.48), vec3(1.,.46,.15), day);
  water += gold * (.12 * exp(-across*across) + .32*shine);
  water = mix(water, vec3(1.,.99,.82), smoothstep(.48, .89, shine));
  pixel = vec4(clamp(water, 0., 1.) * alpha, alpha);
}`;

function surface(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const day = gl.getUniformLocation(program, 'day');
  const time = gl.getUniformLocation(program, 'time');
  return {
    load(image, light) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform1f(day, light);
    },
    draw(seconds) {
      gl.uniform1f(time, seconds);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}

// The painted lake stays visible until the first frame and on graphics loss.
// The breeze has no size when motion is off or the scene has been put away.
export function animateLake(breeze) {
  const canvas = document.createElement('canvas');
  canvas.className = 'alpenglow-lake';
  breeze.prepend(canvas);
  const image = new Image();
  let gl, lake, light, frame, last = 0;
  function stop() {
    bounds.disconnect();
    document.removeEventListener('visibilitychange', fit);
    cancelAnimationFrame(frame);
    canvas.removeEventListener('webglcontextlost', stop);
    canvas.remove();
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    gl = null;
  }
  function draw(now) {
    frame = requestAnimationFrame(draw);
    // Limit idle rendering to 30 fps, even on high refresh rate displays.
    if (now - last < 1000 / 30 - 1) return;
    last = now;
    const next = daylight();
    if (light !== next) {
      light = next;
      canvas.classList.remove('alpenglow-live');
      image.src = new URL(light ? 'day.webp' : 'night.webp', import.meta.url);
    }
    if (!canvas.classList.contains('alpenglow-live')) {
      if (!image.complete) return;
      if (!image.naturalWidth) return stop();
      try {
        lake.load(image, light);
        if (gl.getError() !== gl.NO_ERROR) return stop();
      } catch {
        return stop();
      }
      canvas.classList.add('alpenglow-live');
    }
    lake.draw(now / 1000 * lakeSpeed);
  }
  function fit() {
    cancelAnimationFrame(frame);
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height || document.hidden) {
      canvas.classList.remove('alpenglow-live');
      return;
    }
    if (!lake) {
      gl = canvas.getContext('webgl2', { powerPreference: 'low-power', antialias: false, depth: false });
      if (!gl) return stop();
      try {
        lake = surface(gl);
      } catch (error) {
        console.warn('Alpenglow keeps the painted lake', error);
        return stop();
      }
    }
    // Cap the drawing buffer on wide or high density displays.
    const scale = Math.min(devicePixelRatio, 2, 2048 / width, 400 / height);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    last = -Infinity;
    draw(performance.now());
  }
  const bounds = new ResizeObserver(fit);
  bounds.observe(canvas);
  canvas.addEventListener('webglcontextlost', stop);
  document.addEventListener('visibilitychange', fit);
  return stop;
}
