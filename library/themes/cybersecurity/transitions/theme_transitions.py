"""The Cybersecurity theme's tactical transitions: emerald scan wipe, grid dissolve, obsidian signal dip, and punch zoom.
Pure deterministic functions of the two frames and progress."""
PALETTE = {
    'BG': '#080C12', 'EDGE': '#00E5A0', 'ACCENT': '#00E5A0', 'HEAT': '#FF3B5C', 'HOT': '#E8F0F8', 'BACK': '#0E1520', 'GRID': '#1F2D3E', 'EDGE_MIX': 1, 'VIGNETTE': .22,
    'INK': '#E8F0F8', 'POPPY': '#FF3B5C', 'COBALT': '#22D3EE', 'SUN': '#00E5A0',
}

HELPERS = '''
float glide(float x) { x = clamp(x, 0., 1.); return 1. - pow(1. - x, 3.); }
vec2 mirror(vec2 uv) { return 1. - abs(mod(uv, 2.) - 1.); }
'''
PIXEL, VERTEX = {}, {}

PIXEL['scan_wipe'] = HELPERS + '''
vec3 transition(vec2 uv) {
  float p = glide(progress);
  float edge = mix(-.06, 1.06, p);
  float mask = smoothstep(edge - .015, edge + .015, uv.x);
  vec3 base = mix(getB(uv), getA(uv), mask);
  float beam = exp(-pow((uv.x - edge) / .008, 2.)) * bell(progress);
  return mix(base, vec3(0.0, 0.90, 0.63), beam * .9);
}
'''

PIXEL['matrix_dissolve'] = HELPERS + '''
vec3 transition(vec2 uv) {
  vec2 cell = floor(uv * vec2(18., 32.));
  float threshold = hash(cell + seed) * .7 + uv.y * .2;
  float m = smoothstep(threshold - .08, threshold + .08, progress);
  return mix(getA(uv), getB(uv), m);
}
'''

PIXEL['signal_dip'] = HELPERS + '''
vec3 transition(vec2 uv) {
  float p = progress, env = bell(p), m = ease((p - .4) / .2);
  vec3 base = mix(getA(uv), getB(uv), m);
  return mix(base, vec3(0.03, 0.05, 0.07), pow(env, 1.5) * .9);
}
'''

PIXEL['punch_zoom'] = HELPERS + '''
vec3 transition(vec2 uv) {
  float p = progress, env = bell(p), m = ease((p - .32) / .18);
  float zoomA = 1. + .9 * p * p, zoomB = mix(1.2, 1., glide(p));
  vec2 c = vec2(.5, .46), toCentre = c - uv;
  float offset = hash(uv * resolution), total = 0.;
  vec3 col = vec3(0.);
  for (int i = 0; i < 20; i++) {
    float percent = (float(i) + offset) / 20., weight = 1. - .6 * percent;
    vec2 q = uv + toCentre * percent * env * .5 - c;
    col += mix(getA(mirror(q / zoomA + c)), getB(mirror(q / zoomB + c)), m) * weight; total += weight;
  }
  return col / total;
}
'''
