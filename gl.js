'use strict';
// A small WebGL2 renderer, no libraries: lit solid shapes, a depth buffer and a sun shadow map.
const GL = (() => {
  const SUN = [0.35, 0.78, 0.52].map(v => v / Math.hypot(0.35, 0.78, 0.52));
  const FAR = 40000, SHADOW = 2048, STRIDE = 10;
  const canvas = document.createElement('canvas');
  canvas.width = W * 2; canvas.height = H * 2;
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true });

  // ---------- geometry ----------
  const colours = {};
  function rgba(c) {
    if (colours[c]) return colours[c];
    if (c[0] === '#') return colours[c] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).concat(1);
    const v = c.match(/[\d.]+/g).map(Number);
    return colours[c] = [v[0] / 255, v[1] / 255, v[2] / 255, v[3] ?? 1];
  }
  const builder = size => ({ data: new Float32Array(size), n: 0 });
  let shrink = null;                   // [size, x it shrinks towards]
  function vert(b, p, n, c) {
    if (shrink) p = [shrink[1] + (p[0] - shrink[1]) * shrink[0], p[1] * shrink[0], p[2] * shrink[0]];
    if (b.n + STRIDE > b.data.length) { const more = new Float32Array(b.data.length * 2); more.set(b.data); b.data = more; }
    const d = b.data, i = b.n;
    d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = n[0]; d[i + 4] = n[1]; d[i + 5] = n[2];
    d[i + 6] = c[0]; d[i + 7] = c[1]; d[i + 8] = c[2]; d[i + 9] = c[3];
    b.n += STRIDE;
  }
  const solid = builder(1 << 19), glass = builder(1 << 14);
  let target = solid;
  const pick = c => c[3] < 1 && target === solid ? glass : target;
  const FLAT = [0, 0, 0];               // a zero normal means "do not light"

  const normalOf = (a, b, c) => {
    const u = sub3(b, a), v = sub3(c, a);
    return unit(cross(u, v));
  };
  function tri(a, b, c, colour, unlit) {
    const col = rgba(colour), out = pick(col), n = unlit ? FLAT : normalOf(a, b, c);
    vert(out, a, n, col); vert(out, b, n, col); vert(out, c, n, col);
  }
  // convex polygon
  function face(points, colour, unlit) { for (let i = 2; i < points.length; i++) tri(points[0], points[i - 1], points[i], colour, unlit); }
  function box(x0, x1, y0, y1, z0, z1, side, top = side) {
    face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], side);
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], side);
    face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], side);
    face([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], side);
    face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], top);
  }

  function ballMesh(rows, cols) {
    const p = (i, j) => {
      const a = i / rows * Math.PI, b = j / cols * Math.PI * 2;
      return [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
    };
    const out = [];
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) out.push(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j), p(i + 1, j + 1), p(i, j + 1));
    return out;
  }
  const FINE = ballMesh(10, 14), COARSE = ballMesh(6, 8);
  function sphere(at, radius, colour, scale = [1, 1, 1], mesh = FINE) {
    const col = rgba(colour), out = pick(col);
    for (const v of mesh) vert(out, [at[0] + v[0] * radius * scale[0], at[1] + v[1] * radius * scale[1], at[2] + v[2] * radius * scale[2]],
      unit([v[0] / scale[0], v[1] / scale[1], v[2] / scale[2]]), col);
  }
  // a rounded limb: cylinder with ball ends
  function limb(a, b, width, colour, ends = true) {
    const col = rgba(colour), out = pick(col), r = width / 2, axis = unit(sub3(b, a));
    const side = unit(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), other = cross(axis, side);
    const sides = 10;
    const ring = i => { const t = i / sides * Math.PI * 2, c = Math.cos(t), s = Math.sin(t); return [0, 1, 2].map(k => side[k] * c + other[k] * s); };
    for (let i = 0; i < sides; i++) {
      const n0 = ring(i), n1 = ring(i + 1), at = (p, n) => [p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r];
      for (const [p, n] of [[a, n0], [b, n0], [b, n1], [a, n0], [b, n1], [a, n1]]) vert(out, at(p, n), n, col);
    }
    if (ends) { sphere(a, r, colour, [1, 1, 1], COARSE); sphere(b, r, colour, [1, 1, 1], COARSE); }
  }
  // a tapered part with oval cross-sections; colour may be a function of (side, front, height)
  function loft(a, b, wideWay, rings, colour, sides = 14, steps = 1, frontWay) {
    const axis = unit(sub3(b, a));
    const d = dot3(wideWay, axis);
    let wide = sub3(wideWay, [axis[0] * d, axis[1] * d, axis[2] * d]);
    if (Math.hypot(...wide) < 0.1) wide = cross(axis, [0, 0, 1]);
    wide = unit(wide);
    let deep = unit(cross(axis, wide));
    if (frontWay && dot3(deep, frontWay) < 0) deep = deep.map(v => -v);
    const cuts = [];
    for (let i = 0; i + 1 < rings.length; i++) {
      const [t0, w0, d0] = rings[i], [t1, w1, d1] = rings[i + 1];
      const n = steps > 1 ? Math.max(1, Math.round((t1 - t0) * steps)) : 1;
      for (let j = i ? 1 : 0; j <= n; j++) { const f = j / n; cuts.push([t0 + (t1 - t0) * f, w0 + (w1 - w0) * f, d0 + (d1 - d0) * f]); }
    }
    const circle = Array.from({ length: sides + 1 }, (_, i) => [Math.cos(i / sides * Math.PI * 2), Math.sin(i / sides * Math.PI * 2)]);
    const point = ([t, w, h], [c, s]) => [0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t + wide[k] * c * w + deep[k] * s * h);
    const normal = ([, w, h], [c, s]) => unit([0, 1, 2].map(k => wide[k] * c / Math.max(w, 0.1) + deep[k] * s / Math.max(h, 0.1)));
    for (let i = 0; i + 1 < cuts.length; i++) {
      const r0 = cuts[i], r1 = cuts[i + 1];
      for (let j = 0; j < sides; j++) {
        const c0 = circle[j], c1 = circle[j + 1];
        const paint = typeof colour === 'function' ? colour((c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2, (r0[0] + r1[0]) / 2) : colour;
        const col = rgba(paint), out = pick(col);
        for (const [r, c] of [[r0, c0], [r1, c0], [r1, c1], [r0, c0], [r1, c1], [r0, c1]]) vert(out, point(r, c), normal(r, c), col);
      }
    }
    // close both ends
    for (const r of [cuts[0], cuts[cuts.length - 1]]) {
      const paint = typeof colour === 'function' ? colour(0, -1, r[0]) : colour;
      for (let j = 1; j + 1 < sides; j++) face([point(r, circle[0]), point(r, circle[j]), point(r, circle[j + 1])], paint);
    }
  }
  // a flat blade from a to b: `deep` thick along `facing`, `wide` the other way
  function blade(a, b, wide, deep, colour, facing = [0, 0, 1]) {
    const axis = unit(sub3(b, a)), d = dot3(facing, axis);
    const normal = unit([0, 1, 2].map(i => facing[i] - axis[i] * d)), across = unit(cross(axis, normal));
    const c = (p, s, t) => [0, 1, 2].map(i => p[i] + across[i] * s * wide / 2 + normal[i] * t * deep / 2);
    for (const [s0, t0, s1, t1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) face([c(a, s0, t0), c(b, s0, t0), c(b, s1, t1), c(a, s1, t1)], colour);
    for (const p of [a, b]) face([c(p, -1, -1), c(p, 1, -1), c(p, 1, 1), c(p, -1, 1)], colour);
  }

  // ---------- shaders ----------
  const VS = `#version 300 es
  layout(location=0) in vec3 pos; layout(location=1) in vec3 nrm; layout(location=2) in vec4 col;
  uniform vec3 eye, right, up, fwd, lRight, lUp, lFwd, centre, offset; uniform vec3 turn; uniform vec2 scale; uniform vec2 depth; uniform float extent; uniform bool shadowPass;
  out vec3 vN, vP, vS; out vec4 vC;
  vec3 yaw(vec3 v) { return vec3(turn.x * v.x - turn.y * v.z, v.y, turn.y * v.x + turn.x * v.z); }
  void main() {
    vec3 world = yaw(pos * turn.z) + offset;       // turn = (cos, sin, size)
    vec3 q = world - centre;
    vec3 light = vec3(dot(q, lRight) / extent, dot(q, lUp) / extent, dot(q, lFwd) / 8000.0);
    if (shadowPass) { gl_Position = vec4(light, 1.0); return; }
    vec3 d = world - eye; float z = dot(d, fwd);
    gl_Position = vec4(dot(d, right) * scale.x, dot(d, up) * scale.y, depth.x * z + depth.y, z);
    vN = yaw(nrm); vP = d; vS = light * 0.5 + 0.5; vC = col;
  }`;
  const FS = `#version 300 es
  precision highp float; precision highp sampler2DShadow;
  in vec3 vN, vP, vS; in vec4 vC; out vec4 colour;
  uniform vec3 sun, sunColour, skyColour, groundColour, haze; uniform float mist; uniform sampler2DShadow map; uniform bool shadowPass;
  void main() {
    if (shadowPass) { colour = vec4(1.0); return; }
    vec3 c = vC.rgb;
    if (dot(vN, vN) > 0.1) {
      vec3 n = normalize(vN);
      if (dot(n, vP) > 0.0) n = -n;
      float lit = max(dot(n, sun), 0.0), s = 1.0;
      if (vS.x > 0.0 && vS.x < 1.0 && vS.y > 0.0 && vS.y < 1.0) {
        s = 0.0; float px = 1.0 / ${SHADOW}.0;
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += texture(map, vec3(vS.xy + vec2(i, j) * px, vS.z - 0.0012));
        s /= 9.0;
      }
      vec3 fill = mix(groundColour, skyColour, n.y * 0.5 + 0.5);
      c *= fill + sunColour * lit * s;
      float rim = pow(1.0 - clamp(dot(n, -normalize(vP)), 0.0, 1.0), 4.0);
      c += skyColour * rim * 0.16 * (1.0 - abs(n.y));
      c += sunColour * pow(max(dot(reflect(-sun, n), -normalize(vP)), 0.0), 28.0) * 0.12 * s;
    }
    float far = clamp((length(vP) - mist) / 14000.0, 0.0, 0.55);
    c = mix(c, haze, far);
    colour = vec4(c * vC.a, vC.a);
  }`;

  let prog, uni = {}, dynamic, clear, shadowTex, shadowFbo, statics = {};
  const identity = () => { gl.uniform3f(uni.offset, 0, 0, 0); gl.uniform3f(uni.turn, 1, 0, 1); };
  function init() {
    const compile = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    for (const n of ['eye', 'right', 'up', 'fwd', 'lRight', 'lUp', 'lFwd', 'centre', 'offset', 'turn', 'scale', 'depth', 'extent', 'shadowPass', 'sun', 'sunColour', 'skyColour', 'groundColour', 'haze', 'mist', 'map']) uni[n] = gl.getUniformLocation(prog, n);
    dynamic = mesh(); clear = mesh(); statics = {}; models.clear();
    shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function mesh() {
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    [[0, 3, 0], [1, 3, 3], [2, 4, 6]].forEach(([i, n, off]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, off * 4); });
    gl.bindVertexArray(null);
    return { vao, buf };
  }
  function upload(m, b, usage) { gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); gl.bufferData(gl.ARRAY_BUFFER, b.data.subarray(0, b.n), usage); }

  // Scenery that never moves is built once per ground, split into parts that can be hidden
  function scenery(key, make) {
    if (statics[key]) return statics[key];
    const b = builder(1 << 20), parts = [], before = target;
    target = b;
    make((visible, paint) => { const first = b.n / STRIDE; paint(); parts.push({ first, count: b.n / STRIDE - first, visible }); });
    target = before;
    const m = mesh(); upload(m, b, gl.STATIC_DRAW);
    return statics[key] = { ...m, parts };
  }

  // Drop a scenery set that is no longer wanted (for example the crowd in old kit colours)
  function forget(key) {
    const m = statics[key];
    if (!m) return;
    try { gl.deleteBuffer(m.buf); gl.deleteVertexArray(m.vao); } catch (e) {}
    delete statics[key];
  }

  // A model (such as a player in one pose) is built once, then drawn wherever it is needed
  const models = new Map();
  let placed = [];
  function model(key, make, at, angle, size) {
    if (!gl) return;
    let m = models.get(key);
    if (!m) {
      const b = builder(1 << 17), before = target, was = shrink;
      target = b; shrink = null; make(); target = before; shrink = was;
      m = { ...mesh(), count: b.n / STRIDE };
      upload(m, b, gl.STATIC_DRAW);
      if (models.size > 500) { for (const old of models.values()) { gl.deleteBuffer(old.buf); gl.deleteVertexArray(old.vao); } models.clear(); }
      models.set(key, m);
    }
    placed.push({ m, at, turn: [Math.cos(angle) * 1, Math.sin(angle), size] });
  }

  // Slow devices get a smaller picture without sun shadows
  let low = false;
  function setLow(on) {
    low = on;
    canvas.width = W * (on ? 1 : 2); canvas.height = H * (on ? 1 : 2);
  }

  function scaled(size, x, make) { shrink = [size, x]; make(); shrink = null; }

  function begin() { solid.n = glass.n = 0; target = solid; placed = []; }

  // light: { sun, sky, ground, haze } colours; focus: the point the shadow map is centred on
  function render(scene, light, focus) {
    const reach = Math.hypot(...sub3(cam.eye, focus)), extent = Math.max(700, Math.min(reach * 0.8, 4500));
    const lf = SUN.map(v => -v), lr = unit(cross(lf, [0, 1, 0])), lu = cross(lr, lf);
    const near = NEAR;
    gl.useProgram(prog);
    gl.uniform3fv(uni.eye, cam.eye); gl.uniform3fv(uni.right, cam.r); gl.uniform3fv(uni.up, cam.u); gl.uniform3fv(uni.fwd, cam.f);
    gl.uniform3fv(uni.lRight, lr); gl.uniform3fv(uni.lUp, lu); gl.uniform3fv(uni.lFwd, lf); gl.uniform3fv(uni.centre, focus);
    gl.uniform2f(uni.scale, FOCAL / (W / 2), FOCAL / (H / 2));
    gl.uniform2f(uni.depth, (FAR + near) / (FAR - near), -2 * FAR * near / (FAR - near));
    gl.uniform1f(uni.extent, extent);
    gl.uniform3fv(uni.sun, SUN);
    gl.uniform3fv(uni.sunColour, light.sun); gl.uniform3fv(uni.skyColour, light.sky); gl.uniform3fv(uni.groundColour, light.ground);
    gl.uniform3fv(uni.haze, rgba(light.haze).slice(0, 3));
    gl.uniform1i(uni.map, 0);
    gl.uniform1f(uni.mist, Math.max(3000, reach + 1500));
    upload(dynamic, solid, gl.STREAM_DRAW); upload(clear, glass, gl.STREAM_DRAW);
    const shown = scene.parts.filter(p => p.visible());
    const drawAll = () => {
      identity();
      gl.bindVertexArray(scene.vao);
      for (const p of shown) gl.drawArrays(gl.TRIANGLES, p.first, p.count);
      gl.bindVertexArray(dynamic.vao); gl.drawArrays(gl.TRIANGLES, 0, solid.n / STRIDE);
      for (const p of placed) {
        gl.uniform3fv(uni.offset, p.at); gl.uniform3fv(uni.turn, p.turn);
        gl.bindVertexArray(p.m.vao); gl.drawArrays(gl.TRIANGLES, 0, p.m.count);
      }
      identity();
    };

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    // 1: depth from the sun
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.viewport(0, 0, SHADOW, SHADOW); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
    gl.uniform1i(uni.shadowPass, 1);
    if (!low) drawAll();
    gl.disable(gl.POLYGON_OFFSET_FILL);
    // 2: the picture
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(uni.shadowPass, 0);
    drawAll();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.bindVertexArray(clear.vao); gl.drawArrays(gl.TRIANGLES, 0, glass.n / STRIDE);
    gl.depthMask(true); gl.bindVertexArray(null);
  }

  if (gl) {
    init();
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', init);
  }
  return { ok: !!gl, canvas, begin, render, scenery, face, box, sphere, limb, loft, blade, model, scaled, forget, setLow, isLow: () => low, COARSE,
    stats: () => ({ triangles: (solid.n + glass.n + placed.reduce((s, p) => s + p.m.count * STRIDE, 0)) / STRIDE / 3, models: models.size }) };
})();
