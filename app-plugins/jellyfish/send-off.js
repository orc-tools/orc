// The send-offs. The page tears open on the water: a merged run's jelly takes it in and breaks
// the surface, and a new pull request hatches a bloom.
import { worldSendOffs } from '../../ui/yeet/world-scene.js';
import { lettering } from './bloom-letters.js';
import { growBloom } from './bloom-world.js';

export const sendOffs = {
  look: {
    words: { yeet: 'Surfaced', pr: 'PR opened' },
    drawsWord: true,
    previewWords: { yeet: true, pr: true },
    background: 'linear-gradient(light-dark(#e3f3fa,#06213a),light-dark(#8cc6e4,#020e1d))',
    ink: 'light-dark(#06294a,#fff9ef)',
    glow: '0 0 64px light-dark(#ffffffb8,#ffbf9380)',
    flash: 'light-dark(#fff,#ffe9d6)',
    flashGlow: '#ffbf9390',
  },
  ...worldSendOffs(growBloom, lettering),
};
