import {
  BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Group, Mesh,
  ShaderMaterial, SphereGeometry, TubeGeometry, Vector3,
} from 'three';

const { sin, cos, PI } = Math;
const point = ([x, y, z]) => new Vector3(x, y, z);

// The cast is composited into the lake in display space. A broad pearl
// highlight and narrow backlight give the soft tissue a translucent edge.
function enamel(low, high, gloss = .3, spots = false) {
  return new ShaderMaterial({
    uniforms: { low: { value: low }, high: { value: high }, gloss: { value: gloss }, spots: { value: spots } },
    vertexShader: `
      varying vec3 n, p;
      void main(){
        p = position;
        n = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform vec3 low, high;
      uniform float gloss;
      uniform bool spots;
      varying vec3 n, p;
      void main(){
        vec3 N = normalize(n);
        float rim = pow(1.-max(N.z,0.), 2.);
        float key = dot(N, vec3(-.46,.77,.44));
        vec3 c = mix(low,high,smoothstep(-.78,1.,key));
        c += vec3(.04,.32,.35)*smoothstep(.34,.98,-N.y);
        c += mix(vec3(.32,.97,1.),vec3(.97,.39,1.),N.x*.5+.5)*rim*.78;
        c += vec3(.37,.31,.58)*smoothstep(.6,.97,dot(N,vec3(.82,.55,.16)));
        if(spots) {
          vec2 grid = p.xy * vec2(13.,9.);
          float seed = fract(sin(dot(floor(grid),vec2(7.93,83.7)))*4251.36);
          float d = length(fract(grid)-.5);
          float fleck = 1.-smoothstep(.02,.06+.16*seed,d);
          c += (fleck+.12*exp(-8.*d))*step(.68,seed)*smoothstep(.49,.85,length(p.xy))*vec3(.82,1.,1.);
          c += smoothstep(.31,.88,-p.y)*vec3(.38,.12,.2);
        }
        c += gloss * (pow(max(0.,dot(N,normalize(vec3(-.42,.58,.7)))),36.)
                    + .54*pow(max(0.,dot(N,normalize(vec3(.56,.59,.58)))),64.));
        gl_FragColor = vec4(c,1.);
      }`,
  });
}

function group(parent, x = 0, y = 0, z = 0) {
  const node = new Group();
  parent.add(node);
  node.position.set(x, y, z);
  return node;
}

// Sweep elliptical rings down a curved spine. Only the tail changes
// topology in projection, so the same buffers serve every tail pose.
function sweep(parent, material, steps, sides, profile) {
  const geometry = new BufferGeometry(), index = [];
  const position = new Float32BufferAttribute(new Float32Array((steps + 1) * sides * 3), 3);
  geometry.setAttribute('position', position);
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j, b = i * sides + (j + 1) % sides;
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  geometry.setIndex(index);
  const mesh = new Mesh(geometry, material);
  parent.add(mesh);
  const tangent = new Vector3(), across = new Vector3(), center = new Vector3(), depth = new Vector3();
  function bend(path) {
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      path.getPoint(u, center);
      path.getTangent(u, tangent);
      across.set(-tangent.y, tangent.x, 0).normalize();
      depth.crossVectors(tangent, across);
      const [width, thickness = width] = profile(u);
      for (let j = 0; j < sides; j++) {
        const a = j * 2 * PI / sides;
        const x = width * cos(a), z = thickness * sin(a);
        position.setXYZ(i * sides + j,
          center.x + across.x*x + depth.x*z, center.y + across.y*x + depth.y*z, center.z + depth.z*z);
      }
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }
  return bend;
}

export function axolotl(violet = false) {
  const root = new Group(), head = group(root), torso = group(root, 0, -.54, -.1);
  const skin = enamel([.09,.38,.5], [.66,1,.96]);
  const face = enamel(violet ? [.32,.22,.65] : [.05,.36,.59], violet ? [.98,.83,1] : [.65,1,.97], .32, true);
  const petal = enamel([.37,.12,.73], [1,.54,.88], .52);
  const plume = enamel([.22,.24,.75], [.94,.76,1], .42);
  const light = enamel([.3,.91,1], [1,1,1]);
  const peach = enamel([.81,.27,.58], [1,.7,.75], .12);
  const ink = enamel([.01,.025,.11], [.06,.09,.21], .02);
  const eye = enamel([.004,.012,.06], [.012,.035,.09], .89);
  const orb = new SphereGeometry(1, 40, 28);
  const bead = new SphereGeometry(1, 12, 9);
  function oval(parent, material, x, y, z, w, h, d) {
    const mesh = new Mesh(w > .12 ? orb : bead, material);
    parent.add(mesh);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    return mesh;
  }
  function branch(parent, material, coords, radius, flat = 1) {
    sweep(parent, material, 12, 8, u => {
      const r = radius * Math.sqrt(1 - u*u);
      return [r, r*flat];
    })(new CatmullRomCurve3(coords.map(point)));
  }

  // Flatten the crown, push out the cheeks and round the bottom jaw.
  const skull = orb.clone(), vertices = skull.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const y = vertices.getY(i);
    vertices.setX(i, vertices.getX(i) * (1 - .13*y));
    vertices.setY(i, y * (1 - .14*y*y));
    vertices.setZ(i, vertices.getZ(i) * (1 - .18*y));
  }
  skull.computeVertexNormals();
  const cheeks = new Mesh(skull, face);
  cheeks.scale.set(1.13, .95, .86);
  head.add(cheeks);
  const smile = [[-.33,-.188,.84],[-.21,-.235,.855],[0,-.269,.866],[.21,-.235,.855],[.33,-.188,.84]];
  const mouth = new Mesh(new TubeGeometry(new CatmullRomCurve3(smile.map(point)), 32, .021, 8), ink);
  head.add(mouth);
  const eyes = [], gills = [], limbs = [];
  for (const s of [-1, 1]) {
    const side = group(head);
    side.scale.x = s;
    const socket = group(side, .588, -.026, .716);
    socket.rotation.y = .32;
    eyes.push(socket);
    oval(socket, eye, 0,0,0, .184,.201,.116);
    oval(socket, light, -.05*s,.079,.107, .044,.045,.016);
    oval(socket, light, .061*s,-.064,.104, .016,.017,.01);
    oval(side, ink, .132,-.103,.87, .018,.014,.009);
    oval(side, peach, .777,-.248,.625, .134,.072,.033).rotation.y = .62;
    for (let j = 0; j < 3; j++) {
      oval(side, light, .756+j*.059,-.22+.041*(j%2),.673-j*.044, .015,.015,.012);
    }
    // Three external gill arches on either cheek, with paired lamellae.
    for (let i = 0; i < 3; i++) {
      const stalk = group(side, .917, .285-.28*i, -.15);
      const length = [.94,1.04,.81][i];
      stalk.scale.setScalar(length);
      gills.push({ stalk, i, s });
      branch(stalk, petal, [[0,0,0],[.37,.084,-.095],[.72,.073,-.11],[1,.18,.03]], .11);
      for (let j = 0; j < 8; j++) {
        const x = .21 + .093*j;
        const h = .065 + .146*sin((j+.7)*PI/9);
        const y = .078 + .35*(x-.55)**2;
        for (const edge of [-1,1]) {
          branch(stalk, j > 5 ? light : plume, [[x,y,-.09],[x+.047,y+edge*h*.7,-.066],[x+.15,y+edge*h,.012]], .041,.72);
        }
      }
      oval(stalk, light, .986,.176,.024, .045,.052,.047);
    }
    for (let i = 0; i < 2; i++) {
      const leg = group(torso, s*.36, -.33-i*.79, i ? -.04 : .19);
      leg.scale.x = s;
      limbs.push({ leg, i, s });
      branch(leg, skin, [[0,0,0],[.31,-.18,.04],[.47,-.35,.23],[.65,-.37,.4]], .158);
      oval(leg, skin, .57,-.36,.37,.135,.094,.1);
      const toes = i ? 5 : 4;
      for (let j = 0; j < toes; j++) {
        const offset = j - (toes-1)/2;
        const end = [.82-.04*Math.abs(offset),-.36+offset*.082,.436+offset*.043];
        branch(leg, skin, [[.566,-.36,.38],[.67,-.345+offset*.039,.421],end], .037);
        oval(leg, light, ...end,.026,.022,.024);
      }
    }
  }
  oval(torso, skin, 0,-.61,0, .639,.978,.63);
  oval(torso, enamel([.23,.68,.79],[.93,1,.89]), 0,-.64,.27, .532,.813,.388);
  const tail = group(torso, 0,-1.19,-.18);
  const fin = sweep(tail, plume, 36, 14, u => [.06*(1-u)+.48*sin(PI*u)**.72,.074*(1-u)]);
  const spine = sweep(tail, skin, 36, 12, u => [.41*(1-u)**.83]);
  const path = new CatmullRomCurve3(Array.from({length: 6}, () => new Vector3()));
  function pose(t, { blink = 0, turn = 0, tilt = 0, kick = 0, sweepAngle = 0 } = {}) {
    head.rotation.set(-.04 + .04*sin(3*t), turn, tilt);
    for (const socket of eyes) socket.scale.y = 1 - .94*blink;
    for (const { stalk, i, s } of gills) {
      stalk.rotation.z = .71 - i*.61 + .08*sin(3.6*t+i+s) + kick*.29;
      stalk.rotation.y = .11*sin(3*t+i) - .15;
    }
    for (const { leg, i, s } of limbs) leg.rotation.z = s*(.3*sin(t*4+s+i*3)+kick*(i ? -.6 : .87));
    if (!torso.visible) return;
    // Integrate the tangent down the tail to keep its length through the snap.
    for (let j = 1; j < path.points.length; j++) {
      const angle = sweepAngle + .42*sin(t*4 - j*.83) + (j-3)*.17;
      path.points[j].set(.56*cos(angle), .56*sin(angle), -.08).add(path.points[j-1]);
    }
    fin(path);
    spine(path);
  }
  pose(0);
  return { root, head, torso, pose };
}
