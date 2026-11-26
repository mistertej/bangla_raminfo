// 360° walk-through of a Mandi lane: drag to look round, click a stall label for its details.
// The picture is a drawn sample built from the stall register, not a photograph of the site.
// Loaded after sections.js; it adds the "tour" section type.
(function () {
  const U = window.UI;
  const { t, T, esc, icon, safeHref } = U;

  const STALL = 2.4, WALL = 3, EYE = 1.6, EAVES = 1.1; // metres; heights are relative to the eye
  const COLOUR = { occupied: [47, 111, 214], overdue: [245, 158, 11], vacant: [148, 163, 184], repair: [124, 58, 237], encroached: [220, 38, 38] };
  const PRODUCE = [[231, 76, 60], [243, 156, 18], [46, 204, 113], [241, 196, 15], [155, 89, 182], [230, 126, 34]];
  let spec = null, view = null;

  // ---------- the sample picture ----------
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const noise = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };

  /** colour seen along one ray from the middle of the lane */
  function shade(dx, dy, dz, lane, half) {
    // nearest of: side wall, end of lane, ground
    const tWall = Math.abs(dx) > 1e-6 ? WALL / Math.abs(dx) : Infinity;
    const tEnd = Math.abs(dz) > 1e-6 ? (half + 3) / Math.abs(dz) : Infinity;
    const tGround = dy < -1e-6 ? -EYE / dy : Infinity;
    const hit = Math.min(tWall, tEnd, tGround);
    const x = dx * hit, y = dy * hit, z = dz * hit;
    const fog = Math.min(0.45, hit / 60);
    const sky = mix([214, 232, 250], [110, 160, 224], Math.max(0, dy));
    if (hit === tGround) {
      const grain = noise(Math.floor(x * 14), Math.floor(z * 14));
      const joint = (Math.abs(x / 1.2 % 1) < 0.025 || Math.abs(z / 1.2 % 1) < 0.025) ? -18 : 0;
      const base = Math.abs(x) > WALL - 0.45 ? [128, 118, 106] : [176, 166, 150];
      return mix(base.map(c => c + grain * 18 - 9 + joint), sky, fog * 0.6);
    }
    if (hit === tEnd) {
      if (y > 1.9) return sky;
      if (Math.abs(x) < 1.1 && y < 0.9) return mix([92, 76, 60], sky, fog); // gate
      return mix(y > EAVES ? [176, 82, 62] : [222, 205, 178], sky, fog);
    }
    const stalls = dx < 0 ? lane.left : lane.right;
    const along = (z + half) / STALL, i = Math.floor(along), u = along - i;
    const stall = stalls[i];
    if (y > EAVES + 0.75) return sky;
    if (y > EAVES) return mix(Math.floor(z * 5) % 2 ? [168, 74, 56] : [150, 64, 48], sky, fog); // tin roof
    if (!stall) return mix([214, 198, 172], sky, fog);
    const tone = COLOUR[stall.cls] || COLOUR.vacant;
    if (u < 0.04 || u > 0.96) return mix([96, 72, 50], sky, fog); // post
    if (y > EAVES - 0.45) return mix(Math.floor(u * 8) % 2 ? tone : [248, 248, 244], sky, fog); // striped awning in the status colour
    if (stall.cls === 'vacant' || stall.cls === 'repair') {
      // shutter down, with a hazard band when under repair
      if (stall.cls === 'repair' && y > -0.3 && y < 0) return mix(Math.floor((u + y) * 10) % 2 ? [240, 200, 40] : [40, 40, 40], sky, fog);
      return mix((y * 14) % 1 > -0.5 ? [150, 156, 166] : [126, 132, 142], sky, fog);
    }
    if (y > -0.55) {
      // open shop: shelves of goods against a dim interior
      const shelf = Math.abs(((y + 0.55) % 0.34) - 0.02) < 0.03;
      if (shelf) return mix([120, 92, 62], sky, fog);
      const cell = noise(Math.floor(u * 11) + i * 7, Math.floor((y + 0.55) * 9));
      return mix(cell > 0.45 ? PRODUCE[Math.floor(cell * 97) % PRODUCE.length].map(c => c * 0.8) : [70, 52, 40], sky, fog);
    }
    if (y > -0.75) {
      // heaps on the counter
      const lump = noise(Math.floor(u * 26) + i * 3, Math.floor(y * 22));
      return mix(PRODUCE[(Math.floor(u * 6) + i) % PRODUCE.length].map(c => c * (0.75 + lump * 0.35)), sky, fog);
    }
    return mix(Math.floor(u * 6) % 2 ? [150, 108, 70] : [136, 96, 62], sky, fog); // wooden counter
  }

  /** an equirectangular image, the same layout a 360° camera produces */
  function picture(lane, half) {
    const W = 2048, H = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d'), img = ctx.createImageData(W, H), px = img.data;
    const sin = new Float32Array(W), cos = new Float32Array(W);
    for (let c = 0; c < W; c++) { const lon = ((c + 0.5) / W - 0.5) * 2 * Math.PI; sin[c] = Math.sin(lon); cos[c] = Math.cos(lon); }
    for (let r = 0, k = 0; r < H; r++) {
      const lat = (0.5 - (r + 0.5) / H) * Math.PI, flat = Math.cos(lat), up = Math.sin(lat);
      for (let c = 0; c < W; c++, k += 4) {
        const rgb = shade(flat * sin[c], up, flat * cos[c], lane, half);
        px[k] = rgb[0]; px[k + 1] = rgb[1]; px[k + 2] = rgb[2]; px[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  // ---------- viewer ----------
  const VERTEX = 'attribute vec2 p; varying vec2 at; void main() { at = p; gl_Position = vec4(p, 0.0, 1.0); }';
  const FRAGMENT = `precision highp float; varying vec2 at; uniform sampler2D pic; uniform vec3 f, r, u; uniform vec2 size;
    void main() {
      vec3 d = normalize(f + r * at.x * size.x + u * at.y * size.y);
      gl_FragColor = texture2D(pic, vec2(atan(d.x, d.z) / 6.2831853 + 0.5, 0.5 - asin(d.y) / 3.1415927));
    }`;

  function setUp(canvas) {
    const gl = canvas.getContext('webgl');
    if (!gl) return null;
    const program = gl.createProgram();
    [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]].forEach(([type, source]) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    });
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    const at = name => gl.getUniformLocation(program, name);
    return { gl, f: at('f'), r: at('r'), u: at('u'), size: at('size') };
  }

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  function draw() {
    if (!view || !view.gl) return;
    const { canvas, gl, yaw, pitch, fov, spots } = view;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    gl.viewport(0, 0, canvas.width, canvas.height);
    const f = [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)];
    const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const u = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)];
    const ty = Math.tan(fov / 2), tx = ty * w / h;
    gl.uniform3fv(view.f, f); gl.uniform3fv(view.r, r); gl.uniform3fv(view.u, u); gl.uniform2f(view.size, tx, ty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    spots.forEach(({ el, at }) => {
      const depth = dot(at, f), x = dot(at, r) / depth / tx, y = dot(at, u) / depth / ty;
      const far = Math.hypot(...at);
      el.hidden = depth <= 0 || Math.abs(x) > 1 || Math.abs(y) > 1 || far > 11;
      if (el.hidden) return;
      el.style.left = (x + 1) * w / 2 + 'px';
      el.style.top = (1 - y) * h / 2 + 'px';
      el.style.zIndex = String(100 - Math.round(far * 5));
    });
  }

  function turn(dyaw, dpitch, zoom) {
    view.yaw += dyaw;
    view.pitch = Math.max(-1.1, Math.min(1.1, view.pitch + dpitch));
    view.fov = Math.max(0.6, Math.min(1.7, view.fov + zoom));
    draw();
  }

  function showStall(s) {
    const box = view.root.querySelector('[data-tourinfo]');
    box.innerHTML = `<button type="button" class="wb-close" data-tourclose aria-label="${T('Close')}">${icon('x')}</button><b>${esc(s.id)}</b>
      <dl>${s.facts.map(([k, v]) => `<div><dt>${T(k)}</dt><dd>${T(v)}</dd></div>`).join('')}</dl>
      ${s.href ? `<a class="btn small" href="${safeHref(s.href)}">${T('View record')}${icon('arrow-right')}</a>` : ''}`;
    box.hidden = false;
  }

  function showLane(index) {
    const lane = spec.lanes[index];
    const half = Math.max(lane.left.length, lane.right.length) * STALL / 2;
    const holder = view.root.querySelector('[data-tourspots]');
    holder.innerHTML = '';
    view.root.querySelector('[data-tourinfo]').hidden = true;
    view.root.querySelectorAll('[data-tourlane]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.tourlane === index)));
    view.spots = [[lane.left, -1], [lane.right, 1]].flatMap(([stalls, side]) => stalls.map((s, i) => {
      const el = document.createElement('button');
      el.type = 'button'; el.className = 'tour-spot s-' + s.cls; el.textContent = s.label;
      el.setAttribute('aria-label', s.id + ', ' + t(s.state));
      el.onclick = () => showStall(s);
      holder.appendChild(el);
      return { el, at: [side * (WALL - 0.05), EAVES - 0.62, (i + 0.5) * STALL - half] };
    }));
    const gl = view.gl;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture(lane, half));
    draw();
  }

  function start(root) {
    const canvas = root.querySelector('canvas');
    const ready = setUp(canvas);
    view = { root, canvas, yaw: 0, pitch: 0, fov: 1.25, spots: [] };
    if (!ready) {
      root.querySelector('.tour-stage').innerHTML = `<p class="note">${T('This browser cannot show the 360° view. Use the stall list below.')}</p>`;
      return;
    }
    Object.assign(view, ready);
    let from = null;
    canvas.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!from) return;
      const k = view.fov / canvas.clientHeight;
      turn((from[0] - e.clientX) * k, (e.clientY - from[1]) * k, 0);
      from = [e.clientX, e.clientY];
    });
    ['pointerup', 'pointercancel'].forEach(n => canvas.addEventListener(n, () => { from = null; }));
    canvas.addEventListener('wheel', e => { e.preventDefault(); turn(0, 0, Math.sign(e.deltaY) * 0.08); }, { passive: false });
    canvas.addEventListener('keydown', e => {
      const move = { ArrowLeft: [-0.15, 0, 0], ArrowRight: [0.15, 0, 0], ArrowUp: [0, 0.1, 0], ArrowDown: [0, -0.1, 0], '+': [0, 0, -0.1], '=': [0, 0, -0.1], '-': [0, 0, 0.1] }[e.key];
      if (move) { e.preventDefault(); turn(...move); }
    });
    root.addEventListener('click', e => {
      const lane = e.target.closest('[data-tourlane]');
      if (lane) return showLane(+lane.dataset.tourlane);
      const step = e.target.closest('[data-tourturn]');
      if (step) return turn(...step.dataset.tourturn.split(',').map(Number));
      if (e.target.closest('[data-tourclose]')) root.querySelector('[data-tourinfo]').hidden = true;
      if (e.target.closest('[data-tourfull]')) {
        const stage = root.querySelector('.tour-stage');
        if (document.fullscreenElement) document.exitFullscreen(); else if (stage.requestFullscreen) stage.requestFullscreen();
      }
    });
    view.watch = new ResizeObserver(() => draw());
    view.watch.observe(canvas);
    showLane(0);
  }

  const tool = (attr, label, content) => `<button type="button" ${attr} aria-label="${T(label)}" title="${T(label)}">${content}</button>`;
  const html = s => `<section class="card tour" data-tour>
    <div class="card-head"><h2>${T(s.title)}</h2><span class="chip amber">${T('Sample scene, not a photo of this Mandi')}</span></div>
    ${s.lanes.length > 1 ? `<div class="tour-lanes">${s.lanes.map((l, i) => `<button type="button" data-tourlane="${i}" aria-pressed="${!i}">${T(l.name)}</button>`).join('')}</div>` : ''}
    <div class="tour-stage"><canvas tabindex="0" aria-label="${T('360° view. Drag or use the arrow keys to look around.')}"></canvas>
      <div data-tourspots></div>
      <div class="wb-info" data-tourinfo hidden></div>
      <div class="tour-tools">${tool('data-tourturn="-0.5,0,0"', 'Turn left', icon('chevron-left'))}${tool('data-tourturn="0.5,0,0"', 'Turn right', icon('chevron-right'))}${tool('data-tourturn="0,0,-0.15"', 'Zoom in', '+')}${tool('data-tourturn="0,0,0.15"', 'Zoom out', '−')}${tool('data-tourfull', 'Full screen', '⛶')}</div></div>
    <p class="note">${T('Drag to look around. Click a stall label for its details.')}</p></section>`;

  // ---------- hook into the renderer ----------
  const section = U.section;
  U.section = s => { if (s.type !== 'tour') return section(s); spec = s; return html(s); };
  const drawMaps = U.drawMaps;
  U.drawMaps = root => {
    drawMaps(root);
    const box = root.querySelector('[data-tour]');
    if (box && (!view || view.root !== box)) start(box);
  };
  const reset = U.reset;
  U.reset = key => {
    if (view) {
      if (view.watch) view.watch.disconnect();
      const lose = view.gl && view.gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      view = null;
    }
    reset(key);
  };
})();
