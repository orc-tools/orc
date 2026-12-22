import { InstancedBufferGeometry, LinearFilter, Mesh, PlaneGeometry, ShaderMaterial } from 'three';

// The top of the atlas follows the painted strip pixel for pixel. Red marks
// molten rock, green marks the vent light, and blue is sky above the crater lip.
// Below it sit the lava tile, three ash puffs per light mode, and one ember.
const artwork = `
  uniform sampler2D atlas;
  const vec2 plateSize = vec2(1672., 527.);
  const float tileSize = 112.;
  const vec2 atlasSize = plateSize + vec2(0., tileSize);

  vec3 terrainAt(vec2 point) {
    return texture2D(atlas, clamp(point, vec2(.5), plateSize - .5) / atlasSize).rgb;
  }
  vec4 swatch(float index, vec2 uv) {
    vec2 origin = vec2(index * tileSize, plateSize.y);
    return texture2D(atlas, (origin + .5 + uv * (tileSize - 1.)) / atlasSize);
  }
`;

const lavaVertex = `
  varying vec2 place;
  void main() {
    place = vec2(uv.x, 1. - uv.y);
    gl_Position = vec4(position.xy * 2., 1., 1.);
  }
`;
const lavaFragment = `
  ${artwork}
  uniform float seconds, ventTime, night;
  varying vec2 place;
  void main() {
    vec2 point = place * plateSize;
    vec3 terrain = terrainAt(point);
    if (max(terrain.r, terrain.g) < .002) discard;
    float bank = 1. - 2. * smoothstep(.48, .54, place.x);
    float drop = 1. - smoothstep(.65, .76, place.y);
    vec2 down = point / vec2(65., 106.) - seconds * vec2(bank * .12, .23);
    vec2 along = point / vec2(115., 50.) - seconds * vec2(bank * .12, .06);
    vec4 lava = mix(swatch(0., fract(along)), swatch(0., fract(down)), drop);
    float flow = terrain.r * lava.a * mix(.87, .98, night);

    float flare = smoothstep(.15, 1.85, ventTime) * (1. - smoothstep(2.85, 4.52, ventTime));
    float rim = terrain.g * mix(.27, 1., flare);
    vec3 fire = mix(vec3(1., .35, .08), vec3(1., .84, .44), terrain.g);
    gl_FragColor = vec4(mix(lava.rgb, fire, rim / max(flow + rim, .001)), max(flow, rim));
  }
`;

const puffs = 10;
const plumeVertex = `
  uniform float seconds, ventTime, night;
  varying vec2 place, tileUV;
  varying float tile, opacity;
  float variation(float seed) {
    return fract(sin(seed * 91.7 + 3.4) * 4375.735);
  }
  void main() {
    float id = float(gl_InstanceID);
    vec2 center = vec2(523., 227.);
    vec2 size;
    float angle;
    if (id < ${puffs}.) {
      bool hot = id >= 7.;
      // The high wisps linger. The vent sends up three fresh puffs with each burst.
      float age = hot ? clamp((ventTime - .95 - (id - 7.) * .32) / 3.2, 0., 1.)
                      : fract(seconds / 6.3 + id / 7.);
      float width = hot ? mix(30., 44., variation(id)) : mix(70., 93., variation(id));
      center.x += (variation(id + 1.) - .5) * 13.
               + (hot ? 32. : 85.) * age * age + sin(age * 3.14) * (variation(id + 2.) - .5) * 11.;
      center.y -= age * (hot ? 49. : 115. + 13. * variation(id + 3.));
      size = vec2(width * mix(.21, 1.27, age));
      angle = (variation(id + 4.) - .5) * .9 * age;
      tile = (hot ? 3. : 1. + mod(id, 2.)) + (1. - night) * 3.;
      opacity = smoothstep(0., .12, age) * (1. - smoothstep(.52, 1., age)) * mix(.73, .83, night);
    } else {
      float release = .95 + 1.22 * variation(id);
      float age = clamp((ventTime - release) / 1.24, 0., 1.);
      float reach = (variation(id + 1.) - .46) * 87.;
      float height = mix(13., 61., variation(id + 2.));
      center.x += (variation(id + 3.) - .5) * 19. + age * reach;
      center.y += age * 6. - 4. * height * age * (1. - age);
      size = vec2(1., 1.52) * mix(2., 5., variation(id + 4.)) * (1. - .36 * age);
      angle = (1. - 2. * age) * reach * .012;
      tile = 7.;
      opacity = smoothstep(0., .08, age) * (1. - smoothstep(.62, 1., age));
    }
    float c = cos(angle), s = sin(angle);
    place = center + mat2(c, s, -s, c) * (position.xy * vec2(1., -1.) * size);
    tileUV = vec2(uv.x, 1. - uv.y);
    gl_Position = vec4(place / vec2(1672., 527.) * vec2(2., -2.) + vec2(-1., 1.), 1., 1.);
  }
`;
const plumeFragment = `
  ${artwork}
  varying vec2 place, tileUV;
  varying float tile, opacity;
  void main() {
    vec4 pigment = swatch(tile, tileUV);
    gl_FragColor = vec4(pigment.rgb, pigment.a * opacity * terrainAt(place).b);
  }
`;

export function volcanicBackdrop(scene, atlas) {
  atlas.flipY = false;
  atlas.generateMipmaps = false;
  atlas.minFilter = LinearFilter;
  const uniforms = { atlas: { value: atlas }, seconds: { value: 0 }, ventTime: { value: 0 }, night: { value: 0 } };
  const material = { uniforms, transparent: true, depthWrite: false };
  const quad = new PlaneGeometry(1, 1);
  const ground = new Mesh(quad, new ShaderMaterial({ ...material, vertexShader: lavaVertex, fragmentShader: lavaFragment }));
  const particles = new InstancedBufferGeometry().copy(quad);
  particles.instanceCount = puffs + 32;
  const plume = new Mesh(particles, new ShaderMaterial({ ...material, vertexShader: plumeVertex, fragmentShader: plumeFragment }));
  // Both layers live in painting coordinates, at the far depth behind the rex.
  ground.frustumCulled = plume.frustumCulled = false;
  ground.renderOrder = -2;
  plume.renderOrder = -1;
  scene.add(ground, plume);
  const preference = matchMedia('(prefers-color-scheme: dark)');
  return seconds => {
    const mode = document.documentElement.dataset.theme;
    uniforms.night.value = Number(mode === 'dark' || (mode !== 'light' && preference.matches));
    uniforms.seconds.value = seconds;
    uniforms.ventTime.value = seconds % 7.8;
  };
}
