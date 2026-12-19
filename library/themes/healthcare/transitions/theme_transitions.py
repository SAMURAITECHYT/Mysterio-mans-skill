"""The Healthcare theme's calm clinical transitions: soft zoom, blur dissolve, clinical scan wipe, and gentle teal dip.
Pure deterministic functions of the two frames and progress."""
PALETTE = {
    'BG': '#0B1620', 'EDGE': '#FFFFFF', 'ACCENT': '#0E7C7B', 'HEAT': '#3DD6CE', 'HOT': '#F7FAFC', 'BACK': '#132636', 'GRID': '#0B1620', 'EDGE_MIX': 1, 'VIGNETTE': .16,
    'INK': '#0F1F2E', 'POPPY': '#0E7C7B', 'COBALT': '#1D6FD8', 'SUN': '#F7FAFC',
}

HELPERS = '''
float glide(float x) { x = clamp(x, 0., 1.); return 1. - pow(1. - x, 3.); }
vec2 mirror(vec2 uv) { return 1. - abs(mod(uv, 2.) - 1.); }
'''
PIXEL, VERTEX = {}, {}

PIXEL['soft_zoom'] = HELPERS + '''
vec3 transition(vec2 uv) {
  float p = progress, e = ease(p), env = bell(p);
  float dissolve = ease((p - .3) / .4), zoomA = mix(1., 1.35, e * e), zoomB = mix(.8, 1., e * (2. - e));
  vec2 c = vec2(.5, .48), toCentre = c - uv;
  float offset = hash(uv * resolution), total = 0.;
  vec3 col = vec3(0.);
  for (int i = 0; i < 20; i++) {
    float percent = (float(i) + offset) / 20., weight = 4. * (percent - percent * percent);
    vec2 q = uv + toCentre * percent * env * .35 - c;
    col += mix(getA(mirror(q / zoomA + c)), getB(mirror(q / zoomB + c)), dissolve) * weight; total += weight;
  }
  return col / total;
}
'''

PIXEL['blur_dissolve'] = HELPERS + '''
vec3 transition(vec2 uv) {
  float p = progress, env = bell(p), m = ease((p - .3) / .4), radius = .045 * env * env;
  float turn = hash(uv * resolution) * 2. * PI;
  vec3 col = vec3(0.);
  for (int i = 0; i < 20; i++) {
    float angle = float(i) * 2.39996 + turn, r = sqrt((float(i) + .5) / 20.) * radius;
    vec2 q = uv + vec2(cos(angle), sin(angle) * ratio) * r;
    col += mix(getA(q), getB(q), m);
  }
  return col / 20.;
}
'''

PIXEL['clinical_wipe'] = HELPERS + '''
vec3 transition(vec2 uv) {
  float p = glide(progress);
  float edge = mix(-.08, 1.08, p);
  float mask = smoothstep(edge - .03, edge + .03, uv.x);
  vec3 base = mix(getB(uv), getA(uv), mask);
  float line = exp(-pow((uv.x - edge) / .012, 2.)) * bell(progress);
  return mix(base, vec3(0.95, 0.99, 0.99), line * .75);
}
'''

PIXEL['pulse_dip'] = HELPERS + '''
vec3 transition(vec2 uv) {
  float p = progress, env = bell(p), m = ease((p - .4) / .2);
  vec3 base = mix(getA(uv), getB(uv), m);
  vec3 tint = vec3(0.91, 0.97, 0.97);
  return mix(base, tint, pow(env, 1.5) * .82);
}
'''
