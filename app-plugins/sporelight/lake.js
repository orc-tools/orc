import {
  Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  TextureLoader, Vector2, WebGLRenderTarget,
} from 'three';
import { createStage, range, smooth } from '../../ui/yeet/stage.js';
import { axolotl } from './axolotl.js';

// A second pass samples the actual cast above and below the waterline.
// Project multi-octave swells and capillary ripples onto the lake plane so
// the far bank stays calm while near water breaks reflections organically.
const water = `
  uniform sampler2D bank, actors;
  uniform float time, line, aspect, height, center, reveal, impact;
  uniform bool home;
  varying vec2 v;

  float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * .1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Smooth value noise with analytical derivatives (x = value, yz = grad).
  vec3 vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3. - 2. * f);
    vec2 du = 6. * f * (1. - f);
    float a = hash(i);
    float b = hash(i + vec2(1., 0.));
    float c = hash(i + vec2(0., 1.));
    float d = hash(i + vec2(1., 1.));
    float val = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    vec2 g = du * vec2(
      (b - a) + (a - b - c + d) * u.y,
      (c - a) + (a - b - c + d) * u.x
    );
    return vec3(val, g);
  }

  vec3 waterField(vec2 wp, float t, float dist) {
    vec2 grad = vec2(0.);
    float h = 0.;

    vec3 warp = vnoise(wp * vec2(0.55, 0.85) + vec2(t * 0.12, -t * 0.09));
    vec2 q = wp + warp.yz * 0.16;

    vec2 dirs[7];
    dirs[0] = vec2( 0.18,  0.98);
    dirs[1] = vec2(-0.34,  0.94);
    dirs[2] = vec2( 0.52,  0.85);
    dirs[3] = vec2(-0.62,  0.78);
    dirs[4] = vec2( 0.28, -0.96);
    dirs[5] = vec2(-0.46, -0.89);
    dirs[6] = vec2( 0.76,  0.65);

    float freqs[7];
    freqs[0] = 2.6;  freqs[1] = 4.3;  freqs[2] = 6.9;
    freqs[3] = 10.8; freqs[4] = 16.5; freqs[5] = 25.0; freqs[6] = 36.0;

    float amps[7];
    amps[0] = 0.21;  amps[1] = 0.16;  amps[2] = 0.115;
    amps[3] = 0.078; amps[4] = 0.052; amps[5] = 0.033; amps[6] = 0.020;

    float speeds[7];
    speeds[0] = 1.05; speeds[1] = -1.28; speeds[2] = 1.62;
    speeds[3] = -2.05; speeds[4] = 2.45; speeds[5] = -2.95; speeds[6] = 3.40;

    for (int i = 0; i < 7; i++) {
      float f = freqs[i];
      float att = 1.0 / (1.0 + dist * f * 0.015);
      float a = amps[i] * att;
      vec2 d = dirs[i];
      float ph = dot(q, d) * f + t * speeds[i] + float(i) * 2.13;
      float s = sin(ph);
      float c = cos(ph);
      h += a * (s + 0.22 * s * s);
      grad += d * (a * f * c * (1.0 + 0.44 * s));
    }

    float att1 = 1.0 / (1.0 + dist * 0.11);
    float att2 = 1.0 / (1.0 + dist * 0.24);
    float att3 = 1.0 / (1.0 + dist * 0.48);
    vec3 n1 = vnoise(wp * vec2(2.4, 5.2) + vec2(t * 0.26, -t * 0.21));
    vec3 n2 = vnoise(wp * vec2(5.6, 11.8) + vec2(-t * 0.42, t * 0.34));
    vec3 n3 = vnoise(wp * vec2(12.5, 24.0) + vec2(t * 0.58, t * 0.44));

    h += (n1.x - 0.5) * 0.14 * att1 + (n2.x - 0.5) * 0.07 * att2;
    grad += n1.yz * vec2(0.28, 0.58) * att1
          + n2.yz * vec2(0.32, 0.68) * att2
          + n3.yz * vec2(0.22, 0.48) * att3;

    return vec3(h, grad);
  }

  void main() {
    vec2 p = v;
    #ifdef CHAT_WATER
    // Only the submerged part of the painting is drawn on this canvas.
    p.y *= .444;
    #else
    p.y /= height;
    #endif
    float below = max(.444 - p.y, 0.);
    float depth = smoothstep(0., .444, below);
    float waterMask = smoothstep(0., .005, below);
    float t = time;

    float dist = 1.0 / (below + 0.044);
    vec2 wp = vec2((p.x - 0.5) * aspect * dist * 0.52, dist * 0.56);

    vec3 wf = waterField(wp, t, dist);
    float waveH = wf.x * waterMask;
    vec2 grad = wf.yz * (0.14 + 0.28 * smoothstep(0., .24, below)) * waterMask;

    #ifndef CHAT_WATER
    vec2 delta = vec2((v.x - center) * aspect, v.y - line);
    vec2 ell = delta * vec2(1., 4.5);
    float d = length(ell);
    float radius = home ? .072 : .19;
    float ring = d / radius + .04 * waveH;
    float ringEnv = exp(-1.35 * max(0., ring - .92)) * smoothstep(.42, .98, ring);
    float wakePhase = 12.5 * ring - t * 3.0 + 0.55 * sin(4.0 * ring - t * 0.9);
    float wakeWave = sin(wakePhase);
    float wakeSlope = cos(wakePhase) * ringEnv * waterMask;
    vec2 radDir = d > 1e-4 ? (ell / d) * vec2(1.0, 2.2) : vec2(0.);
    grad += radDir * (wakeSlope * (home ? 0.55 : 0.78));

    float splash = exp(-26. * abs(d - impact * (home ? .36 : .68))) * (1. - impact) * (home ? .75 : 1.);
    // A fluted crown rises at impact, with the rear lip behind the cast.
    float theta = atan(delta.y * 4.5, delta.x);
    float lobe = .5 + .5 * sin(13. * theta + 1.2 * sin(5. * theta));
    float crown = sin(3.14159 * min(1., impact * 2.35));
    float jet = home ? 0.0 : crown * (.048 + .042 * lobe) * exp(-46. * abs(d - .125 - impact * .28));

    #endif
    vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));

    float distortScale = waterMask * (0.15 + 0.85 * pow(max(depth, 1e-4), 0.72));
    vec2 uvOff = vec2(N.x * 0.015 / aspect, N.z * 0.012) * distortScale;
    #ifdef CHAT_WATER
    // Break the tall streaks into short reflections along the ripples.
    uvOff.x += N.z * .026 * smoothstep(0., .09, below);
    #endif
    vec2 uv1 = clamp(p + uvOff, vec2(0.001), vec2(0.999));
    // Clamp water taps strictly below the shoreline so reflections never bleed sky.
    if (below > 0.001) uv1.y = min(uv1.y, .442);
    vec2 uv2 = clamp(p + uvOff * vec2(1.45, 0.55) + vec2(0.0, -0.003 * depth), vec2(0.001), vec2(0.999));
    if (below > 0.001) uv2.y = min(uv2.y, .442);
    vec3 color = mix(texture2D(bank, uv1).rgb, texture2D(bank, uv2).rgb, 0.34 * depth);

    float crest = clamp(N.z * 0.65 - N.x * 0.15, -0.5, 0.6);
    color *= mix(1.0, 0.88 + 0.42 * smoothstep(-0.35, 0.45, crest), waterMask);

    vec3 V = normalize(vec3((0.5 - p.x) * 0.32, 0.22 + 0.38 * depth, 1.0));
    float ndotv = max(dot(N, V), 0.0);
    float fresnel = pow(max(1.0 - ndotv, 1e-4), 4.2);
    vec3 R = reflect(-V, N);

    vec3 troughTint = vec3(0.008, 0.022, 0.048);
    vec3 facetTint = vec3(0.042, 0.145, 0.225);
    float facetLit = smoothstep(0.05, 0.55, N.z) * (0.45 + 0.55 * fresnel);
    color = mix(color, mix(color * 0.88 + troughTint * 0.2, color + facetTint * 0.58, facetLit), waterMask * (0.32 + 0.38 * depth));

    vec3 Lleft = normalize(vec3(-0.74, 0.24, -0.63));
    vec3 Lright = normalize(vec3(0.74, 0.24, -0.63));
    vec3 Lmid = normalize(vec3(0.0, 0.34, -0.94));

    float leftWeight = smoothstep(0.86, 0.02, p.x);
    float rightWeight = smoothstep(0.14, 0.98, p.x);
    float midWeight = 1.0 - smoothstep(0.0, 0.52, abs(p.x - 0.5));

    float rLeft = max(dot(R, Lleft), 1e-4);
    float rRight = max(dot(R, Lright), 1e-4);
    float rMid = max(dot(R, Lmid), 1e-4);
    float sLeft = pow(rLeft, 34.0) * 0.55 + pow(rLeft, 140.0) * 1.15;
    float sRight = pow(rRight, 34.0) * 0.55 + pow(rRight, 140.0) * 1.15;
    float sMid = pow(rMid, 28.0) * 0.34 + pow(rMid, 110.0) * 0.62;

    float glintFade = waterMask * smoothstep(0.0, 0.055, below) * (0.42 + 0.58 * depth);
    color += vec3(0.24, 0.94, 0.96) * sLeft * leftWeight * glintFade * 0.65;
    color += vec3(0.74, 0.48, 1.00) * sRight * rightWeight * glintFade * 0.62;
    color += vec3(0.22, 0.64, 0.80) * sMid * (0.30 + 0.70 * midWeight) * glintFade * 0.48;

    #ifdef CHAT_WATER
    vec2 spread = vec2(.0025, 0.);
    vec3 soft = texture2D(bank, uv1 - spread).rgb + texture2D(bank, uv1 + spread).rgb;
    gl_FragColor = vec4(mix(color, soft * .5, .45), 1.);
    #else
    float sky = smoothstep(.68, 1., p.y);
    float haze = exp(-length((v - vec2(.44, .53)) * vec2(aspect, 1.)) * 3.8);
    color = mix(color, vec3(.031, .052, .10) + vec3(.02, .19, .26) * haze, sky);

    color += vec3(.18, .79, .98) * jet * 9.;
    float shore = line + .004 * waveH + .012 * splash + .4 * jet;
    float submerged = 1. - smoothstep(shore - .0025, shore + .0025, v.y);
    vec4 actor = texture2D(actors, v);
    vec2 mirror = vec2(v.x + N.x * 0.015, shore + (shore - v.y) * 1.48 + N.z * 0.015);
    vec4 reflection = texture2D(actors, mirror);
    float shine = submerged * exp(-abs(delta.y) * 12.5);

    color += vec3(.08, .40, .52) * exp(-ring * ring * .38) * shine;
    color = mix(color, reflection.rgb, .50 * shine * reflection.a);

    float meniscus = exp(-30. * abs(ring - 1.01)) * smoothstep(shore + .016, shore - .004, v.y);
    float ringCrest = pow(max(1e-4, .5 + .5 * wakeWave), 10.) * ringEnv;
    color += vec3(.46, .94, 1.0) * (meniscus * .45 + ringCrest * .48 + splash * .65);

    color = color * (1. - actor.a * (1. - submerged)) + actor.rgb * (1. - submerged);
    color += vec3(.27, .81, 1.) * jet * 7. * step(delta.y, 0.);
    float alpha = home ? 1. - sky : mix(actor.a * (1. - submerged), 1., reveal);
    gl_FragColor = vec4(color * alpha, alpha);
    #endif
  }`;

export function lake(container, mode) {
  const chat = mode === 'chat';
  const home = mode === 'home';
  const stage = createStage(container, { environment: false });
  const { renderer, scene, canvas } = stage;
  stage.floor.visible = false;
  const camera = new OrthographicCamera(-1,1,1,-1,.1,50);
  camera.position.z = 14;
  const pet = chat ? null : axolotl();
  if (pet) scene.add(pet.root);
  const frame = chat ? null : new WebGLRenderTarget(1,1, { samples: home ? 0 : 2 });
  const composite = new Scene();
  const painting = new TextureLoader().loadAsync(new URL('./lake.webp', import.meta.url).href);
  const uniforms = {
    bank: { value: null }, actors: { value: frame?.texture }, home: { value: home },
    time: { value: 0 }, aspect: { value: 1 }, height: { value: home ? 1 : .58 },
    line: { value: home ? .24 : .204 }, center: { value: home ? .73 : .43 },
    reveal: { value: 0 }, impact: { value: 1 },
  };
  const plane = new Mesh(new PlaneGeometry(2,2), new ShaderMaterial({
    uniforms, fragmentShader: water, defines: chat ? { CHAT_WATER: 1 } : {},
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
  }));
  plane.frustumCulled = false;
  composite.add(plane);
  function resize() {
    const width = container.clientWidth, height = container.clientHeight;
    if (!width || !height) return;
    if (chat) {
      uniforms.aspect.value = width * .444 / height;
      renderer.setSize(Math.ceil(width / 2), Math.ceil(height / 2), false);
      return;
    }
    const aspect = width/height;
    const h = home ? Math.max(7, 20/aspect) : Math.max(7.45, 9.6/aspect);
    const y = home ? .24 : Math.max(.204, .5-2.2/h);
    Object.assign(camera, { left: -h*aspect/2, right: h*aspect/2, bottom: -h*y, top: h*(1-y) });
    camera.updateProjectionMatrix();
    uniforms.aspect.value = aspect;
    uniforms.line.value = y;
    uniforms.height.value = home ? 1 : y/.352;
    renderer.setSize(width, height, false);
    const size = renderer.getDrawingBufferSize(new Vector2());
    frame.setSize(size.x,size.y);
  }
  resize();
  let disposed = false;
  const ready = painting.then(texture => {
    if (disposed) return texture.dispose();
    uniforms.bank.value = texture;
    if (!chat) return stage.warm();
  });
  function render(t, center, impact = 1) {
    uniforms.time.value = t;
    if (frame) {
      uniforms.center.value = center/camera.right/2+.5;
      uniforms.impact.value = impact;
      uniforms.reveal.value = smooth(range(t,.43,1.26));
      renderer.setRenderTarget(frame);
      renderer.render(scene,camera);
      renderer.setRenderTarget(null);
    }
    renderer.render(composite,camera);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    plane.geometry.dispose();
    plane.material.dispose();
    frame?.dispose();
    uniforms.bank.value?.dispose();
    stage.dispose();
  }
  return { scene, camera, pet, canvas, ready, render, resize, dispose };
}

export function peeking(container) {
  const pool = lake(container, 'home');
  const { root, torso, pose } = pool.pet;
  torso.visible = false;
  let lastT = 1.8, boopAt = -10;
  function hit() {
    const cam = pool.camera;
    const width = cam.right - cam.left, height = cam.top - cam.bottom;
    if (!(width > 0 && height > 0)) return null;
    return {
      x: (root.position.x - cam.left) / width,
      y: (cam.top - root.position.y) / height,
      w: Math.min(.42, 3.1 / width),
      h: Math.min(.62, 1.95 / height),
    };
  }
  function boop() {
    boopAt = lastT;
  }
  function booping() {
    const age = lastT - boopAt;
    return age >= 0 && age < 1.15;
  }
  function render(t) {
    lastT = t;
    const peek = Math.sin(t*.73);
    const age = t - boopAt;
    const active = age >= 0 && age < 1.15;
    const env = active ? Math.exp(-age * 3.8) : 0;
    const squash = active ? Math.sin(Math.min(1, age / .12) * Math.PI) * .22 - Math.sin(Math.max(0, age - .12) * 14) * env * .16 : 0;
    const hop = active ? Math.sin(Math.min(1, age / .52) * Math.PI) * .28 : 0;
    const joy = active ? Math.sin(age * 16) * env : 0;
    const impact = active ? Math.min(1, age / 1.15) : 1;
    root.position.set(
      pool.camera.right*.46,
      .36+.115*peek-.42*Math.max(0, Math.cos(t*.58))**14 + hop - squash * .12,
      0,
    );
    root.scale.set(1 + squash * .85, 1 - squash * .8, 1);
    root.rotation.z = joy * .14;
    pose(t, {
      blink: active && age < .42 ? Math.max(.9, Math.sin(age / .42 * Math.PI)) : Math.max(0, 1-Math.abs(t%5.1-3.7)*8),
      turn: -.18+.13*Math.sin(.67*t) + joy * .25,
      tilt: .065*Math.sin(1.3*t) + joy * .18,
      kick: active ? env * 1.45 : 0,
    });
    pool.render(t, root.position.x, impact);
  }
  return { ...pool, render, boop, booping, hit };
}
