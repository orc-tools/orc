import {
  CanvasTexture, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry,
  ShaderMaterial, SphereGeometry,
} from 'three';
import { keys, fall, out, pulse, range, smooth, whip, wobble } from '../../ui/yeet/stage.js';
import { createFactory } from '../../ui/yeet/factory.js';
import swamp from '../swamp/scene.js';
import skin from './factory.js';
import { lake } from './lake.js';

export { lake, peeking } from './lake.js';

const { sin, cos, PI } = Math;
const hit = 2.91, pop = 3.32;

function card(title) {
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0c1930';
  ctx.strokeStyle = '#92fff4';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(6,6,588,348,28);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#92fff4';
  ctx.font = 'bold 39px system-ui';
  ctx.fillText('Pull request', 98,78);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(47,51);
  ctx.lineTo(47,78);
  ctx.moveTo(78,78);
  ctx.quadraticCurveTo(81,43,63,49);
  ctx.stroke();
  for (const [x,y] of [[47,49],[47,78],[78,78]]) {
    ctx.beginPath();
    ctx.arc(x,y,7,0,2*PI);
    ctx.fill();
  }
  ctx.fillStyle = '#edf6fb';
  ctx.font = '600 40px system-ui';
  const lines = [''];
  for (const word of (title || 'This run').split(/\s+/)) {
    const line = lines.at(-1);
    if (line && ctx.measureText(line+' '+word).width > 514) lines.push(word);
    else lines[lines.length-1] = line ? line+' '+word : word;
    if (lines.length > 2) break;
  }
  lines.slice(0,2).forEach((line, i) => {
    const shorten = ctx.measureText(line).width > 514 || (i && lines.length > 2);
    if (shorten) {
      const chars = Array.from(line).slice(0,80);
      while (chars.length && ctx.measureText(chars.join('')+'…').width > 514) chars.pop();
      line = chars.join('')+'…';
    }
    ctx.fillText(line,40,147+50*i);
  });
  for (const [i,color] of ['#8cf6c8','#caadff','#6cd9ff'].entries()) {
    ctx.fillStyle = color;
    ctx.fillRect(40,239+29*i,[378,462,274][i],13);
  }
  return new Mesh(new PlaneGeometry(1.94,1.164),new MeshBasicMaterial({
    map: new CanvasTexture(canvas), side: DoubleSide, transparent: true, toneMapped: false,
  }));
}

// Thin-film colour bands shift with the viewing angle. A small amount of
// glass remains at the centre so the card can still be read through it.
function soap(splash = false) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { splash: { value: splash } },
    vertexShader: `
      varying vec3 normalView;
      void main() {
        normalView = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 normalView;
      uniform bool splash;
      void main() {
        vec3 n = normalize(normalView);
        float edge = pow(1.-abs(n.z),1.45);
        vec3 tint = vec3(.62,.78,.93)+vec3(.38,.22,.07)*cos(vec3(.3,2.4,4.)+n.y*4.+n.z*6.+n.x*2.);
        float spark = pow(max(0.,dot(n,normalize(vec3(-.5,.69,.5)))),120.)
                    + .56*pow(max(0.,dot(n,normalize(vec3(.43,-.81,.38)))),80.);
        gl_FragColor = splash
          ? vec4(.8*tint+vec3(.17,.44,.52)+spark,min(1.,.42+edge*.58+spark))
          : vec4(tint+spark,min(1.,.042+edge*.94+spark));
      }`,
  });
}

function spray(scene, film) {
  const bead = new SphereGeometry(1, 16, 12);
  const water = soap(true);
  const drops = Array.from({ length: 74 }, (_,i) => {
    const drop = new Mesh(bead,film);
    scene.add(drop);
    const angle = i*2.39996;
    const speed = 1.3+(i*31%49)/10;
    const r = .036+(i*17%13)*.013;
    return { drop, i, x: cos(angle), y: sin(angle), speed, r };
  });
  return (t, entry, exit) => {
    for (const { drop, i, x, y, speed, r } of drops) {
      // Three separate bursts reuse the same droplets. A few bubbles drift
      // between them while the character gathers the page.
      const burst = t >= pop;
      const age = burst ? t-pop : (t >= 2.76 ? t-2.85 : t-.59) - i%9*.026;
      const size = burst ? r*1.37 : r*.84;
      let stretch = 1;
      if (i < 18 && !burst) {
        drop.position.set(x*4.8+.24*sin(2*t+i), (i*.68+t*.78)%5.8, -1);
      } else if (burst) {
        const travel = speed*(1-Math.exp(-age*2.35));
        drop.position.set(exit.x+x*travel,exit.y+y*travel+age*.69,1+y);
      } else {
        drop.position.set(entry+x*(.77+age*speed),age*(speed*1.85-10.2*age), y*.75);
        stretch = 1+Math.max(0,1-age*3)*1.8;
      }
      drop.material = burst || i < 18 ? film : water;
      drop.rotation.z = burst ? 0 : -x*.55;
      drop.visible = (burst || i < 18 || age > 0) && drop.position.y > 0;
      const fade = burst ? 1-smooth(range(age,.68+i%7*.09,1.54)) : 1;
      drop.scale.set(size*fade,size*stretch*fade,size*fade);
    }
  };
}

function merge(container, title) {
  const stage = lake(container, 'merge');
  const { root, pose } = stage.pet;
  const film = soap(), shell = new Mesh(new SphereGeometry(1,48,32),film);
  const pr = card(title);
  const scatter = spray(stage.scene,film);
  stage.scene.add(pr,shell);

  function render(t) {
    // Surface, look up at the paper, then tuck and kick. The tail sweeps
    // up through the card's lower edge just before the host's landing beat.
    const rise = keys(t, [[.27,-1.64],[.68,.48,out],[.9,.12,fall],[1.48,3.68,out],
      [1.97,3.19,fall],[2.49,3.33],[2.72,2.66],[hit,3.17,out],[3.16,2.38,fall],
      [3.45,.09,fall],[3.87,.75,out],[4.26,.39,fall],[4.95,.53]]);
    const x = keys(t, [[.8,-.68],[1.58,-.91],[2.68,-1.44],[hit,-1],[3.48,-.36],[4.9,-.14]]);
    const coil = pulse(t,2.42,hit);
    const kick = pulse(t,2.69,3.24);
    root.position.set(x,rise,0);
    root.rotation.z = -.09+.23*coil-.28*kick+.1*wobble(t,hit);
    pose(t, {
      turn: .34*pulse(t,1.2,3.5) + .06*sin(5*t),
      tilt: .12*sin(3.2*t)+.21*coil,
      kick: kick+.8*pulse(t,.9,1.63),
      blink: Math.max(pulse(t,1.01,1.17),pulse(t,2.63,2.79),pulse(t,3.43,3.63)),
      sweepAngle: keys(t, [[.6,-2.5],[1.6,-3.36],[2.24,-3.05],[2.71,-1.8],[hit,.74,whip],[3.13,1.46,out],[3.6,-.68]]),
    });
    const fire = range(t,hit,pop);
    const gather = smooth(range(t,1.68,2.31));
    const scale = gather*(1-smooth(range(t,pop-.07,pop)));
    const position = pr.position;
    position.set(1.65+.19*sin(3.5*t)-.42*out(fire),
      2.41+.31*cos(3*t)+1.46*out(fire),1.2);
    pr.visible = shell.visible = t > 1.68 && t < pop;
    pr.rotation.set(-.15,.19*sin(t*4),-.09+.12*sin(t*5)+2*PI*smooth(fire));
    pr.scale.setScalar(scale);
    shell.position.copy(position);
    const bubble = 1.33*smooth(range(t,1.84,2.33))*(1+.17*pulse(t,3.19,pop));
    shell.scale.set(bubble*(1+.1*kick),bubble*(1-.13*kick),bubble);
    scatter(t,x,position);
    stage.render(t,x,range(t,t < hit ? .68 : 3.08,t < hit ? 1.88 : 4.32));
  }
  return { canvas: stage.canvas, ready: stage.ready, dispose: stage.dispose, render };
}

export default {
  look: {
    words: { yeet: 'MERGED.', pr: swamp.look.words.pr },
    previewWords: { yeet: true },
    background: 'radial-gradient(ellipse at 50% 56%,#14394c 0%,#0a1324 58%,#070c16 100%)',
    ink: '#d7fffa', glow: '0 4px 0 #446092,0 0 40px #5eead484',
  },
  factory: (container, options) => createFactory(container,skin,options),
  yeet: merge,
  pr: (...args) => swamp.pr(...args),
};
