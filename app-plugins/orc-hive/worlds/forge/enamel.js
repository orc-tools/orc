// Townlet packs each rigid part into a single mesh. Mark only the figure's
// solid faces, leaving the island materials under the ordinary world lighting.
export function finish(drawing, start = 0, moving = 0) {
  for (const piece of drawing.pieces.slice(start)) {
    if (!piece.surface && piece.layer === 'solid') piece.surface = 6;
  }
  for (const mover of drawing.movers.slice(moving)) {
    // The portrait has its own painted shadows. Leave the deck and bridges
    // in the sun pass, without drawing every braid and eyelid twice.
    mover.drawing.castShadow = false;
    finish(mover.drawing);
  }
}

export const enamel = /* glsl */ `
  // Only the figures at the forge wear these materials. Keep the map's
  // lighting and add a soft key, a cool rim and reflected fire on the bust.
  if (vSurface >= 6) {
    vec3 n = normalize(vNormal);
    vec3 base = vTrue;
    float key = max(0.,dot(n,vec3(-.52,.67,.53)));
    float edge = pow(1. - clamp(n.z, 0., 1.), 2.0);
    float top = max(.0,n.x * .63 + n.y * .77);
    float warmth = max(.0,-n.y * .94 + n.z * .22);
    float shine = max(0.,dot(n,normalize(vec3(-.42,.58,.76))));
    float gleam = max(0.,dot(n,normalize(vec3(.65,.2,.78))));
    float power = vSurface == 7 ? 1. : .0;
    float fire = .86 + .10*sin(uTime*4.) + .04*sin(uTime*9.);
    vec3 fill = vec3(.12,.16,.29) + vec3(.14,.16,.1)*max(0.,n.z);
    vec3 light = fill + key*vec3(.98,.94,.61) + vec3(.16,.49,.79)*top*top;
    vec3 bounce = vec3(1.,.41,.068)*warmth*fire;
    float varnish = mix(.076,.52,power);
    vec3 enamel = base*(light + bounce*.97);
    enamel += vec3(.26,.85,1.)*edge*(.04+.78*top*top);
    enamel += vec3(1.,.56,.14)*edge*(.05+.55*warmth*warmth);
    enamel += (vec3(1.,.91,.71)*pow(shine,32.) + vec3(.35,.69,1.)*pow(gleam,62.))*varnish;
    if (vSurface == 7) {
      float band = dot(n,vec3(.35,.89,.09));
      float stripe = smoothstep(.16,.19,abs(band))*(1.-smoothstep(.23,.45,abs(band)));
      enamel *= .72 + stripe*.8;
      enamel += vec3(.83,.51,.22)*pow(shine,97.) + vec3(.96,.67,.36)*pow(warmth,12.);
    }
    if (vSurface == 9) {
      vec3 fillSkin = vec3(.057,.158,.219)+vec3(.11,.116,.085)*max(0.,n.z);
      vec3 wrapped = vec3(1.11,1.03,.8)*smoothstep(-.34,1.06,dot(n,vec3(-.62,.59,.515)));
      enamel = base*(fillSkin+wrapped+vec3(.045,.29,.8)*top*top+bounce*.41);
      float softbox = max(0.,dot(n,normalize(vec3(-.62,.29,.74))));
      enamel += vec3(1.,.92,.79)*(.17*pow(softbox,26.)+.32*pow(softbox,80.)+.18*pow(shine,48.));
      enamel += vec3(.47,.89,1.)*.21*pow(gleam,38.);
      enamel = enamel*vRim.rgb+vec3(.57,1.,.68)*edge*(.027+.46*top*top)+bounce*.045;
    }
    if (vSurface == 10) enamel = base*(.85+.24*key-.12*n.y)*vRim.x;
    if (vSurface == 11) {
      // Fibres follow each swept lock. Only shade their finer highlights
      // when there are enough pixels, or they shimmer across the wide map.
      float u = vRim.x+.008*sin(8.*vRim.y+12.*vRim.x);
      float fibre = 1.+(.114*sin(u*121.)+.095*sin(u*231.)+.061*cos(u*355.))*(1.-smoothstep(.006,.034,fwidth(u)));
      float ao = vRim.z*smoothstep(.0,.92,.19+.81*max(0.,n.z));
      enamel = base*(fill+key*vec3(1.12,.99,.92)+.35*top*top+1.25*bounce)*fibre*ao;
      enamel += (vec3(.15,.096,.071)*pow(shine,16.)+vec3(.54,.39,.29)*pow(shine,91.)+vec3(.08,.12,.19)*pow(gleam,56.))*ao*fibre;
      enamel += vec3(.13,.35,.62)*top*top*edge*.57+bounce*edge*.205;
    }
    if (vSurface == 12) {
      vec2 uv = (vRim.xy-.5)*2.;
      float iris = smoothstep(.58,.67,vRim.z)*(1.-smoothstep(.81,.98,vRim.z));
      enamel = vec3(.009,.004,.009)+base*iris*(1.1-.79*uv.y);
      enamel += vec3(.114,.144,.182)*smoothstep(.22,.7,uv.y)*(1.-smoothstep(.54,.88,uv.y));
      enamel += vec3(.025,.034,.046)*pow(shine,15.);
    }
    if (vSurface == 13) enamel = base*(.64+.48*key+.21*warmth);
    if (vSurface == 14) enamel = base*(.64+.5*key+.19*n.z)+bounce*.34;
    vec3 lit = enamel + vShine.rgb*vShine.a*.78;
    // Compress highlights before Townlet's bloom. Only polished hardware,
    // pinpricks of light and the magic in the pot should cast a halo.
    vec3 high = max(vec3(0.),lit-.67);
    float roll = vSurface == 7 ? 1.64 : vSurface == 9 ? 1.74 : 3.27;
    outgoingLight = min(vec3(.67),lit)+high/(1.+roll*high);
    outgoingLight += vShine.rgb*max(.0,vShine.a-.71)*1.22;
  }
`;
