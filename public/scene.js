/* A cena 3D do salão: globo com manivela, tabuleiro, cartelas e fichas.
   Uso: const scene = await makeScene(canvas, { onCell }); depois scene.setMode / setCards / setDrawn / mark... */
async function makeScene(canvas, { onCell }) {
  const T = THREE;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COLS = ['#0a8f94', '#e2231a', '#f08a00', '#d81b72', '#2b57c9'];
  const LETTERS = 'BINGO';
  const FONT = '"Lilita One", "Arial Black", sans-serif';
  await Promise.race([document.fonts.load(`40px ${FONT}`, 'BINGO 0123456789'), new Promise(r => setTimeout(r, 2500))]).catch(() => {});

  const R = new T.WebGLRenderer({ canvas, antialias: true });
  R.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  R.shadowMap.enabled = true;
  R.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(35, 1, 0.1, 60);

  /* ---------- luz ---------- */
  scene.add(new T.HemisphereLight('#fff6e8', '#5c7f78', 1.5));
  const sun = new T.DirectionalLight('#fff1d6', 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.002;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  { // reflexos para o latão e as bolas
    const env = new T.Scene();
    env.background = new T.Color('#41505a');
    const lamp = (c, x, y, z, w, h) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    lamp('#ffffff', -5, 6, 4, 5, 4); lamp('#ffe9b0', 6, 3, 3, 3, 5); lamp('#5f8f78', 0, -6, 0, 12, 12); lamp('#fff', 0, 2, 8, 6, 2);
    const pm = new T.PMREMGenerator(R);
    scene.environment = pm.fromScene(env, 0.03).texture;
  }
  const std = (color, o) => new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.55, envMapIntensity: 0.35 }, o));
  const brass = std('#e0a52e', { metalness: 0.9, roughness: 0.28, envMapIntensity: 1.3 });
  const wood = std('#6b3a1e', { roughness: 0.5 });
  const steel = std('#d5dbe0', { metalness: 0.95, roughness: 0.25, envMapIntensity: 1.3 });
  const mesh = (geo, mat, x = 0, y = 0, z = 0, shadow = true) => {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; return m;
  };
  function paint(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }

  /* ---------- cortina de veludo no fundo ---------- */
  function star(g, x, y, r, color) {
    g.fillStyle = color; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
    g.closePath(); g.fill();
  }
  const velvet = paint(16, 512, g => {
    const f = g.createLinearGradient(0, 0, 0, 512); f.addColorStop(0, '#0b3242'); f.addColorStop(0.55, '#17607a'); f.addColorStop(1, '#0d3b4e');
    g.fillStyle = f; g.fillRect(0, 0, 16, 512);
  });
  const cloth = new T.Mesh(new T.PlaneGeometry(44, 26, 440, 1), new T.MeshStandardMaterial({ map: velvet, roughness: 0.8, envMapIntensity: 0.12 }));
  { // pregas do pano
    const p = cloth.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 4.6 + Math.sin(p.getX(i) * 0.9) * 1.3) * 0.3 + Math.sin(p.getX(i) * 0.83 + 1) * 0.3);
    cloth.geometry.computeVertexNormals();
  }
  cloth.position.z = -26;
  scene.add(cloth);

  /* ---------- mesa ---------- */
  const table = new T.Group();
  const top = new T.Mesh(new T.PlaneGeometry(60, 23), std('#1f7a55', { roughness: 0.95, envMapIntensity: 0.1 }));
  top.rotation.x = -Math.PI / 2; top.position.z = -12.5; top.receiveShadow = true;
  const lace = new T.Mesh(new T.PlaneGeometry(60, 0.55), std('#6b3a1e', { roughness: 0.5 })); // borda de madeira
  lace.position.set(0, 0.2, -23.9);
  table.add(top, lace);
  scene.add(table);
  // pano e mesa são só cenário: pintados antes, nunca escondem cartelas nem tabuleiro
  [cloth, top, lace].forEach((o, i) => { o.renderOrder = i - 3; o.material.depthWrite = false; });

  /* ---------- varal de lâmpadas ---------- */
  const FLAGS = 34;
  const flags = new T.InstancedMesh(new T.SphereGeometry(0.42, 16, 12), new T.MeshBasicMaterial(), FLAGS);
  const warm = new T.Color('#ffd98a'), dim = new T.Color('#c98a35'), tint = new T.Color();
  for (let i = 0; i < FLAGS; i++) flags.setColorAt(i, warm);
  flags.frustumCulled = false;
  const cord = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: '#06202b' }));
  cord.frustumCulled = false;
  scene.add(flags, cord);

  /* ---------- globo: a esfera de arame gira na manivela; um copinho de latão pega uma bola por vez,
     a portinhola abre embaixo e a bola rola pelo trilho até o batente ---------- */
  const globe = new T.Group(); // cabe em 3.35 x 2.95, centrado na origem
  const CY = 0.42;
  const cage = new T.Group(); cage.position.y = CY;
  const ring = (r, w, mat) => mesh(new T.TorusGeometry(r, w, 6, 80), mat);
  for (let i = 0; i < 12; i++) { const m = ring(1, 0.0095, brass); m.rotation.x = (i + 0.5) * Math.PI / 12; cage.add(m); }
  for (const x of [-0.94, -0.8, -0.6, -0.38, 0.38, 0.6, 0.8, 0.94]) { const m = ring(Math.sqrt(1 - x * x), 0.0085, brass); m.position.x = x; m.rotation.y = Math.PI / 2; cage.add(m); }
  for (const x of [-0.17, 0.17]) { const m = ring(Math.sqrt(1 - x * x) + 0.004, 0.02, brass); m.position.x = x; m.rotation.y = Math.PI / 2; cage.add(m); } // cintas que seguram o copinho
  for (const s of [-1, 1]) cage.add(mesh(new T.CylinderGeometry(0.17, 0.2, 0.05, 28), brass, s * 0.985).rotateZ(Math.PI / 2), mesh(new T.CylinderGeometry(0.05, 0.05, 0.34, 16), steel, s * 1.14).rotateZ(Math.PI / 2));
  const cup = new T.Group(); cup.position.y = -1; cage.add(cup);
  const brassIn = brass.clone(); brassIn.side = T.DoubleSide;
  cup.add(mesh(new T.CylinderGeometry(0.175, 0.175, 0.24, 28, 1, true), brassIn, 0, -0.06), ring(0.175, 0.018, brass).translateY(0.06).rotateX(Math.PI / 2), ring(0.175, 0.018, brass).translateY(-0.18).rotateX(Math.PI / 2));
  const flap = new T.Group(); flap.position.set(0, -0.185, -0.18);
  flap.add(mesh(new T.CylinderGeometry(0.18, 0.18, 0.022, 28), steel, 0, 0, 0.18), mesh(new T.CylinderGeometry(0.022, 0.022, 0.2, 10), steel).rotateZ(Math.PI / 2));
  cup.add(flap);
  const counter = mesh(new T.SphereGeometry(0.1, 20, 14), brass, 0, 1); cage.add(counter); // contrapeso do copinho
  { // manivela
    const arm = mesh(new T.CapsuleGeometry(0.035, 0.46, 6, 12), steel, 1.36, -0.23);
    const grip = mesh(new T.CapsuleGeometry(0.068, 0.17, 8, 18), std('#c8281e', { roughness: 0.3 }), 1.5, -0.46); grip.rotation.z = Math.PI / 2;
    cage.add(mesh(new T.SphereGeometry(0.075, 18, 12), brass, 1.34), arm, grip);
  }
  globe.add(cage);
  const BASE = -1.4;
  globe.add(mesh(new T.BoxGeometry(2.75, 0.1, 1.5), wood, 0, BASE + 0.05, 0.14));
  const tube = (pts, r, mat) => mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)), false, 'catmullrom', 0.2), 48, r, 10), mat);
  for (const s of [-1, 1]) { // suportes em A, de tubo
    globe.add(tube([[s * 1.17, BASE + 0.1, 0.5], [s * 1.17, CY - 0.25, 0.12], [s * 1.17, CY, 0], [s * 1.17, CY - 0.25, -0.12], [s * 1.17, BASE + 0.1, -0.5]], 0.038, steel));
    globe.add(mesh(new T.CylinderGeometry(0.105, 0.105, 0.1, 24), brass, s * 1.17, CY).rotateZ(Math.PI / 2));
    for (const z of [-0.5, 0.5]) globe.add(mesh(new T.CylinderGeometry(0.075, 0.085, 0.05, 18), brass, s * 1.17, BASE + 0.12, z));
  }
  /* trilho: desce de trás para a frente, vira e corre até o batente */
  const TRACK = [[0, -1.0, -0.12], [0, -1.05, 0.3], [-0.1, -1.09, 0.6], [-0.42, -1.12, 0.74], [-0.9, -1.16, 0.76]];
  const line = new T.CatmullRomCurve3(TRACK.map(p => new T.Vector3(...p)));
  {
    const L = [], Rr = [], up = new T.Vector3(0, 1, 0), side = new T.Vector3(), q = new T.Vector3(), tg = new T.Vector3();
    for (let i = 0; i <= 24; i++) {
      line.getPointAt(i / 24, q); line.getTangentAt(i / 24, tg); side.crossVectors(tg, up).normalize().multiplyScalar(0.085);
      L.push([q.x + side.x, q.y - 0.115, q.z + side.z]); Rr.push([q.x - side.x, q.y - 0.115, q.z - side.z]);
    }
    globe.add(tube(L, 0.016, steel), tube(Rr, 0.016, steel));
    for (const [x, y, z] of [TRACK[0], TRACK[2], TRACK[4]]) globe.add(mesh(new T.CylinderGeometry(0.018, 0.018, y - 0.13 - BASE - 0.1, 10), steel, x, (y - 0.13 + BASE + 0.1) / 2, z), mesh(new T.BoxGeometry(0.2, 0.016, 0.03), steel, x, y - 0.13, z));
    globe.add(mesh(new T.CylinderGeometry(0.15, 0.15, 0.04, 24), brass, -1.07, -1.15, 0.76).rotateZ(Math.PI / 2));
  }
  scene.add(globe);

  /* ---------- as 75 bolas ---------- */
  const ballGeo = new T.SphereGeometry(1, 32, 20);
  const br = 0.132;
  const mundo = Fisica.criar(0.985, br); // o movimento dentro do globo está em fisica.js
  const balls = [null];
  for (let n = 1; n <= 75; n++) {
    const col = Math.floor((n - 1) / 15);
    const map = paint(512, 256, g => {
      g.fillStyle = COLS[col]; g.fillRect(0, 0, 512, 256);
      for (const x of [128, 384]) {
        g.fillStyle = '#fffdf6'; g.beginPath(); g.arc(x, 128, 66, 0, 7); g.fill();
        g.fillStyle = '#26100c'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = `28px ${FONT}`; g.fillText(LETTERS[col], x, 88);
        g.font = `74px ${FONT}`; g.fillText(n, x, 142);
        if (n === 6 || n === 9 || n === 66) g.fillRect(x - 20, 174, 40, 6);
      }
    });
    const m = mesh(ballGeo, new T.MeshStandardMaterial({ map, roughness: 0.22, envMapIntensity: 0.55 }), 0, 0, 0, false);
    balls.push({ n, m, st: '', f: mundo.nova([0, 0, 0], [0, 0, 0, 1]) });
  }
  function toCage(b) {
    if (b.st === 'cage') return;
    b.st = 'cage'; b.tw = null; b.m.castShadow = false;
    const { p, v, w, q } = b.f;
    do for (let i = 0; i < 3; i++) p[i] = (Math.random() - (i === 1 ? 0.8 : 0.5)) * 1.5; while (Math.hypot(...p) > 0.84);
    v.fill(0); w.fill(0); b.f.alvo = null; mundo.bolas.add(b.f);
    globe.add(b.m); b.m.scale.setScalar(br); b.m.quaternion.random(); b.m.quaternion.toArray(q);
  }
  balls.forEach(b => b && toCage(b));

  const q4 = new T.Quaternion();
  let spin = 0, pull = null; // pull: sorteio em andamento
  function physics(dt) {
    mundo.avancar(dt, spin);
    for (const b of balls) if (b && mundo.bolas.has(b.f)) { const { p, q } = b.f; b.m.position.set(p[0], p[1] + CY, p[2]); b.m.quaternion.fromArray(q); }
  }

  /* ---------- tabuleiro das bolas sorteadas ---------- */
  const board = new T.Group(); // 16.9 x 5.9
  const slot = n => [((n - 1) % 15) - 6.55, 2 - Math.floor((n - 1) / 15)];
  board.add(mesh(new T.BoxGeometry(16.9, 5.9, 0.4), wood, 0, 0, -0.3));
  const face = new T.Mesh(new T.PlaneGeometry(16.5, 5.5), new T.MeshStandardMaterial({
    roughness: 0.85, envMapIntensity: 0.1,
    map: paint(1980, 660, g => {
      g.fillStyle = '#fff3d6'; g.fillRect(0, 0, 1980, 660);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const X = x => (x + 8.25) * 120, Y = y => (2.75 - y) * 120;
      for (let r = 0; r < 5; r++) {
        g.fillStyle = COLS[r]; g.fillRect(0, r * 132, 132, 132);
        g.fillStyle = '#fff'; g.font = `96px ${FONT}`; g.fillText(LETTERS[r], 66, r * 132 + 72);
      }
      for (let n = 1; n <= 75; n++) {
        const [x, y] = slot(n);
        g.fillStyle = '#c7b48d'; g.beginPath(); g.arc(X(x), Y(y), 52, 0, 7); g.fill();
        g.fillStyle = '#e9ddc0'; g.beginPath(); g.arc(X(x), Y(y) + 4, 47, 0, 7); g.fill(); // encaixe da bola
        g.fillStyle = '#86714a'; g.font = `52px ${FONT}`; g.fillText(n, X(x), Y(y) + 4);
      }
    }),
  }));
  face.position.z = -0.09;
  board.add(face);
  for (const s of [-1, 1]) board.add(mesh(new T.CylinderGeometry(0.06, 0.06, 14, 8), steel, s * 7, 9.8, -0.3, false));
  scene.add(board);

  /* ---------- cartelas e fichas ---------- */
  const CW = 5, CH = 5.95, PX = 150, G0 = 0.2, GY = 1.14, CELL = 0.92;
  const beanGeo = new T.CylinderGeometry(0.37, 0.37, 0.07, 40).rotateX(Math.PI / 2); // ficha de acrílico
  const beanMat = std('#d81b72', { roughness: 0.15, envMapIntensity: 0.8, transparent: true, opacity: 0.5 });
  const rr = (w, h, r) => {
    const s = new T.Shape(), x = w / 2, y = h / 2;
    s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
    s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s;
  };
  const slabGeo = new T.ExtrudeGeometry(rr(CW + 0.16, CH + 0.16, 0.22), { depth: 0.16, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  const hand = new T.Group(); scene.add(hand);
  let cards = [];
  function drawCard(c) {
    const g = c.ctx, W = CW * PX, H = CH * PX;
    g.fillStyle = '#fffaf0'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#12394f'; g.fillRect(0, 0, W, GY * PX - 12);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 25; i++) {
      const col = i % 5, row = Math.floor(i / 5), s = CELL * PX;
      const x = (G0 + col * CELL) * PX, y = (GY + row * CELL) * PX, X = x + s / 2, Y = y + s / 2;
      if (row === 0) {
        g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(X, 80, 62, 0, 7); g.fill();
        g.fillStyle = COLS[col]; g.font = `96px ${FONT}`; g.fillText(LETTERS[col], X, 85);
      }
      const on = c.marks.has(i);
      g.fillStyle = c.win.has(i) ? '#ffb400' : on ? '#fff0f6' : '#ffffff'; g.fillRect(x + 3, y + 3, s - 6, s - 6);
      g.strokeStyle = '#b9c6cc'; g.lineWidth = 3; g.strokeRect(x + 3, y + 3, s - 6, s - 6);
      if (c.nums[i]) { g.fillStyle = '#26100c'; g.font = `78px ${FONT}`; g.fillText(c.nums[i], X, Y + 5); }
      else star(g, X, Y + 3, s * 0.42, '#f0a500');
    }
    c.tex.needsUpdate = true;
  }
  function setCards(list) {
    for (const c of cards) { hand.remove(c.o); c.tex.dispose(); }
    cards = list.map((nums, k) => {
      const cv = document.createElement('canvas'); cv.width = CW * PX; cv.height = CH * PX;
      const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
      const o = new T.Group();
      const slab = new T.Mesh(slabGeo, std(['#19a7a5', '#2b57c9', '#d81b72', '#f08a00'][k])); slab.position.z = -0.2;
      const front = new T.Mesh(new T.PlaneGeometry(CW, CH), new T.MeshBasicMaterial({ map: tex })); front.position.z = 0.002;
      const shade = new T.Mesh(new T.ShapeGeometry(rr(CW + 0.2, CH + 0.2, 0.25)), new T.MeshBasicMaterial({ color: '#04141c', transparent: true, opacity: 0.28 }));
      shade.position.set(0.22, -0.24, -0.5);
      o.add(shade, slab, front); hand.add(o);
      front.userData.k = k;
      const c = { k, nums, o, front, tex, ctx: cv.getContext('2d'), marks: new Set(), win: new Set(), beans: [], born: now, kick: 0 };
      drawCard(c); return c;
    });
    layout();
  }
  function mark(k, i, on = true, quiet) {
    const c = cards[k]; if (!c || c.marks.has(i) === on) return;
    if (on) {
      c.marks.add(i);
      const b = new T.Mesh(beanGeo, beanMat);
      b.userData = { i, t: quiet || calm ? 1 : 0, r: Math.random() * 6 };
      b.position.set(-CW / 2 + G0 + (i % 5 + 0.5) * CELL, CH / 2 - GY - (Math.floor(i / 5) + 0.5) * CELL, 0.12);
      b.rotation.z = Math.random() * 1.2 - 0.6;
      c.o.add(b); c.beans.push(b); if (!quiet) c.kick = 1;
    } else {
      c.marks.delete(i);
      const j = c.beans.findIndex(b => b.userData.i === i); c.o.remove(c.beans[j]); c.beans.splice(j, 1);
    }
    drawCard(c);
  }
  function glow(k, cells) { const c = cards[k]; if (c) { c.win = new Set(cells); drawCard(c); } }
  function refuse(k) { if (cards[k]) cards[k].no = 1; }

  /* ---------- confete ---------- */
  const CONF = 220;
  const conf = new T.InstancedMesh(new T.PlaneGeometry(0.09, 0.06), new T.MeshBasicMaterial({ side: T.DoubleSide }), CONF);
  conf.frustumCulled = false; conf.visible = false; scene.add(conf);
  const bits = Array.from({ length: CONF }, (_, i) => { conf.setColorAt(i, new T.Color(['#ffc21a', '#19a7a5', '#fff', '#ff6fa5', '#2b57c9'][i % 5])); return { p: new T.Vector3(), v: new T.Vector3(), r: Math.random() * 6 }; });
  let party = 0;
  function celebrate() {
    if (calm) return;
    party = 5; conf.visible = true;
    for (const b of bits) { at(W * Math.random(), H * (Math.random() * 0.5 - 0.6), 5.5, b.p); b.v.set((Math.random() - 0.5) * 0.8, -Math.random() - 0.4, 0); }
  }

  /* ---------- posição na tela ---------- */
  let W = 1, H = 1, mode = 'menu', now = 0, tableY = 0, rects = {};
  const tan = Math.tan(17.5 * Math.PI / 180);
  const unit = depth => 2 * depth * tan / H; // quanto vale 1px nessa distância
  function at(px, py, depth, out = new T.Vector3()) {
    out.set(px / W * 2 - 1, 1 - py / H * 2, 0.5).applyMatrix4(camera.projectionMatrixInverse);
    return out.multiplyScalar(-depth / out.z);
  }
  const place = (o, r, depth, w, h) => { o.scale.setScalar(Math.min(r.w / w, r.h / h) * unit(depth)); at(r.x + r.w / 2, r.y + r.h / 2, depth, o.position); };
  function layout() {
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
    R.setSize(W, H, false);
    camera.aspect = W / H; camera.setViewOffset(W, H, 0, H * 0.3, W, H); camera.updateProjectionMatrix();
    const wide = W > H * 1.05, low = H < 500, top = low ? 50 : 62, bot = low ? 62 : 84, h = H - top - bot;
    let g, b, k, call;
    if (mode === 'menu') {
      g = wide ? { x: W * 0.03, y: H * 0.1, w: W * 0.45, h: H * 0.82 } : { x: W * 0.12, y: 52, w: W * 0.76, h: H * 0.3 };
      b = { x: wide ? W * 0.05 : 0, y: -H * 0.8, w: W * 0.5, h: 100 };
      call = { x: g.x + g.w / 2, y: g.y, w: 10, h: 10 }; k = { x: 0, y: H * 1.5, w: W, h: H * 0.3 };
    } else if (wide) {
      const L = Math.min(W * 0.47, 720);
      b = { x: 18, y: top, w: L - 18, h: Math.min(h * 0.42, (L - 18) * 0.35) };
      const y = b.y + b.h + 12, rest = H - bot - y;
      g = { x: 14, y, w: L * 0.55, h: rest };
      call = { x: 14 + L * 0.56, y, w: L * 0.44 - 14, h: rest };
      k = { x: L + 16, y: top, w: W - L - 32, h };
    } else {
      g = { x: 8, y: top, w: W * 0.42, h: h * 0.27 };
      call = { x: W * 0.45, y: top, w: W * 0.55 - 10, h: h * 0.27 };
      b = { x: 10, y: top + h * 0.285, w: W - 20, h: Math.min(h * 0.2, (W - 20) * 0.35) };
      const y = b.y + b.h + 12; k = { x: 8, y, w: W - 16, h: H - bot - y };
    }
    place(globe, g, 14, 3.35, 2.95); place(board, b, 17, 16.9, 5.9);
    globe.rotation.x = wide ? 0 : 0.17; // em pé, a câmera fica rente à mesa: inclina para mostrar o trilho
    tableY = globe.position.y - (wide ? 1.41 : 1.52) * globe.scale.x; table.position.y = tableY;
    cloth.position.y = at(0, H / 2, 26).y;
    sun.position.set(-5, 9, 6).add(globe.position); sun.target.position.copy(globe.position);
    const c = sun.shadow.camera, e = 3.2 * globe.scale.x; c.left = c.bottom = -e; c.right = c.top = e; c.near = 1; c.far = 30; c.updateProjectionMatrix();
    // cartelas: a grade que deixa cada uma maior
    let best = { s: 0 };
    for (let n = 1; n <= cards.length; n++) {
      const rows = Math.ceil(cards.length / n), s = Math.min(k.w / n / (CW + 0.5), k.h / rows / (CH + 0.45), H * 0.13);
      if (s > best.s) best = { s, n, rows };
    }
    cards.forEach((card, i) => {
      const { s, n, rows } = best, row = Math.floor(i / n), inRow = Math.min(n, cards.length - row * n);
      const x = k.x + k.w / 2 + (i % n - (inRow - 1) / 2) * (CW + 0.5) * s, y = k.y + k.h / 2 + (row - (rows - 1) / 2) * (CH + 0.45) * s;
      card.home = at(x, y, 8); card.o.scale.setScalar(s * unit(8));
    });
    // varal de lâmpadas
    const pts = [], sag = low ? 14 : 30, waves = wide ? 3 : 2, size = unit(20) * (low ? 10 : wide ? 16 : 11);
    flags.userData = { size, p: [] }; flags.count = wide ? FLAGS : 17;
    for (let i = 0; i <= 90; i++) { const u = i / 90, f = (u * waves) % 1; pts.push(at(-10 + u * (W + 20), (low ? 30 : 44) + sag * 4 * f * (1 - f), 20)); }
    cord.geometry.setFromPoints(pts);
    for (let i = 0; i < flags.count; i++) flags.userData.p.push(pts[Math.round((i + 0.5) / flags.count * 90)]);
    rects = { globe: g, board: b, call, cards: k, wide, low };
    const ball = Math.min(call.h * (low ? 0.6 : 0.42), call.w * 0.48, 150);
    rects.ball = ball;
    api.onLayout && api.onLayout(rects);
  }

  /* ---------- caminho da bola: globo, copinho, trilho, destaque, tabuleiro ---------- */
  const tmp = new T.Vector3(), Q0 = new T.Quaternion(), yAxis = new T.Vector3(0, 1, 0);
  const spots = {
    stop: () => [globe.localToWorld(tmp.set(...TRACK[4])), br * globe.scale.x],
    hero: () => [at(rects.call.x + rects.ball / 2, rects.call.y + rects.ball / 2, 9, tmp), rects.ball / 2 * unit(9)],
    board: n => { const [x, y] = slot(n); return [board.localToWorld(tmp.set(x, y, 0.1)), 0.46 * board.scale.x]; },
  };
  const go = (b, steps) => { mundo.bolas.delete(b.f); scene.attach(b.m); b.st = 'out'; b.m.castShadow = true; b.steps = steps; next(b); };
  function next(b) {
    const s = b.steps.shift(); if (!s) return;
    b.spot = s[0]; b.tw = { t: 0, dur: s[1], turns: s[2] || 0, arc: s[3] || 0, p: b.m.position.clone(), s: b.m.scale.x, q: b.m.quaternion.clone() };
  }
  let shown = [];
  function setDrawn(list, instant) {
    if (pull) finish();
    if (list.length < shown.length || list.some((n, i) => i < shown.length && shown[i] !== n)) { balls.forEach(b => b && toCage(b)); shown = []; }
    const fresh = list.slice(shown.length), last = list[list.length - 1];
    if (fresh.length > 1 || instant) {
      for (const n of list) go(balls[n], [[n === last ? 'hero' : 'board', 0.01]]);
    } else if (fresh.length) {
      const prev = balls[shown[shown.length - 1]];
      if (prev) go(prev, [['board', 0.8, 1, 0.5]]);
      if (calm) go(balls[last], [['hero', 0.01]]);
      else { // freia o globo com o copinho para baixo
        const a = cage.rotation.x, v = Math.max(spin, 1); let to = Math.ceil(a / 6.2832) * 6.2832; while (to - a < v * 0.5) to += 6.2832;
        const b = balls[last]; b.st = 'pull'; b.m.castShadow = true;
        pull = { b, t: 0, a, v, to, s: 0, vs: 0, sons: 0 };
      }
    }
    shown = list.slice();
  }
  /* Um sorteio: o globo freia com o copinho para baixo e a bola abre caminho até ele (1,2 s), a portinhola abre,
     a bola cai no trilho, rola ganhando velocidade, bate no batente, volta um pouco e para. */
  const T_STOP = 1.2, T_ABRE = 1.38, T_FALL = 1.72, T_FIM = 3.05, CUP = -1.04, pos = new T.Vector3(), ant = new T.Vector3(), eixo = new T.Vector3();
  const LONGE = line.getLength(), som = (n, s) => { if (pull.sons < n) { pull.sons = n; api.onSom && api.onSom(s); } };
  const rolar = (m, de, para) => { // gira o que a distância pede: rolar sem deslizar
    eixo.set(0, 1, 0).cross(ant.subVectors(para, de)); const d = eixo.length();
    if (d > 1e-6) m.quaternion.premultiply(q4.setFromAxisAngle(eixo.divideScalar(d), d / br));
  };
  function finish() { const { b } = pull; pull = null; b.f.alvo = null; b.m.position.set(...TRACK[4]); go(b, [['hero', 0.5, 0, 0.3]]); api.onChega && api.onChega(); }
  /* Parado para a festa: o globo termina a volta e segura a bola; se ela já caiu, espera no trilho. */
  let parado = false;
  function drawStep(dt) {
    const d = pull, { b } = d;
    if (parado) {
      if (d.t > T_FALL + 0.2 || (d.t < T_STOP && d.t > T_STOP - 0.02)) { spin = 0; return; }
      if (d.t < T_STOP) dt = Math.min(dt, T_STOP - 0.01 - d.t);
    }
    d.t += dt;
    if (d.t < T_STOP) { // curva que sai da velocidade atual e chega parada
      const u = d.t / T_STOP, h = d.to - d.a, was = cage.rotation.x;
      cage.rotation.x = d.a + h * (3 * u * u - 2 * u ** 3) + d.v * T_STOP * (u - 2 * u * u + u ** 3);
      spin = Math.max(0, (cage.rotation.x - was) / Math.max(dt, 0.001));
      b.f.alvo = u > 0.2 ? [0, -0.95, 0, 40 * u] : null;
      return;
    }
    if (d.y === undefined) { d.y = b.f.p[1]; d.x = b.f.p[0]; d.z = b.f.p[2]; mundo.bolas.delete(b.f); cage.rotation.x = 0; spin = 0; }
    flap.rotation.x = 1.5 * Math.min(1, Math.max(0, (d.t - T_ABRE + 0.05) / 0.1)) * Math.min(1, Math.max(0, (T_FIM - 0.4 - d.t) / 0.3));
    if (d.t < T_ABRE) { const k = Math.min(1, (d.t - T_STOP) / 0.14), e = k * k; pos.set(d.x * (1 - e), d.y + (CUP - d.y) * e, d.z * (1 - e)); }
    else if (d.t < T_FALL) { som(1, 'abre'); const k = (d.t - T_ABRE) / (T_FALL - T_ABRE); pos.set(0, CUP + (TRACK[0][1] - CY - CUP) * k * k, TRACK[0][2] * k); }
    else {
      som(2, 'cai');
      const f = Math.min(dt, d.t - T_FALL);
      if (!d.vs && !d.s) d.vs = 0.5;
      d.vs += (d.bateu ? 1.6 : 2.3) * f; d.s += d.vs * f;
      if (d.s >= LONGE) { d.s = LONGE; if (d.vs > 0.25) som(3, 'bate'); d.vs = d.vs > 0.25 ? -d.vs * 0.3 : 0; d.bateu = true; }
      line.getPointAt(Math.max(0, d.s) / LONGE, pos); pos.y -= CY;
      const q = d.t - T_FALL; if (q < 0.3) pos.y += Math.abs(Math.sin(q / 0.15 * Math.PI)) * 0.07 * (1 - q / 0.3); // quique ao cair no trilho
      pos.y += CY; if (d.antes) rolar(b.m, d.antes, pos); (d.antes = d.antes || new T.Vector3()).copy(pos); pos.y -= CY;
    }
    b.m.position.set(pos.x, pos.y + CY, pos.z);
    if (d.t >= T_FIM) finish();
  }
  function shelve() { const b = balls[shown[shown.length - 1]]; if (b && b.spot === 'hero') go(b, [['board', 0.8, 1, 0.5]]); }

  /* ---------- toque nas cartelas ---------- */
  const ray = new T.Raycaster(), ptr = new T.Vector2(); let down = null;
  const aim = { x: 0, y: 0 }, lean = { x: 0, y: 0 };
  function cellAt(e) {
    const r = canvas.getBoundingClientRect();
    ptr.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(cards.map(c => c.front))[0]; if (!hit) return null;
    const col = Math.floor((hit.uv.x * CW - G0) / CELL), row = Math.floor(((1 - hit.uv.y) * CH - GY) / CELL);
    return col >= 0 && col < 5 && row >= 0 && row < 5 ? { k: hit.object.userData.k, i: row * 5 + col } : null;
  }
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 14) return;
    const c = cellAt(e); if (c) onCell(c.k, c.i);
  });
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    aim.x = e.clientX / W - 0.5; aim.y = e.clientY / H - 0.5;
    canvas.style.cursor = e.target === canvas && mode === 'play' && cellAt(e) ? 'pointer' : '';
  });

  /* ---------- quadro a quadro ---------- */
  const ease = t => 1 - (1 - t) ** 3, M = new T.Matrix4(), E = new T.Euler(), Q = new T.Quaternion(), S = new T.Vector3();
  let prev = 0, dead = false;
  function frame(ms) {
    if (dead) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.12, (ms - prev) / 1000 || 0.016); prev = ms; now += dt;
    if (canvas.clientWidth !== W || canvas.clientHeight !== H) layout();
    if (pull) drawStep(dt);
    else { spin += ((calm || parado ? 0 : 2.1) - spin) * Math.min(1, dt * 1.5); cage.rotation.x += spin * dt; flap.rotation.x = 0; }
    physics(dt);
    const lk = calm ? 0 : Math.min(1, dt * 4); lean.x += (aim.x - lean.x) * lk; lean.y += (aim.y - lean.y) * lk;
    globe.rotation.y = -0.38 + lean.x * 0.25; board.rotation.y = lean.x * 0.05;

    for (const b of balls) {
      if (!b || b.st !== 'out') continue;
      const [p, s] = spots[b.spot](b.n);
      if (b.tw) {
        const w = b.tw; w.t = Math.min(1, w.t + dt / w.dur); const k = ease(w.t);
        b.m.position.lerpVectors(w.p, p, k); b.m.position.y += Math.sin(k * Math.PI) * w.arc;
        b.m.scale.setScalar(w.s + (s - w.s) * k);
        if (b.spot === 'hero' || b.spot === 'board') { b.m.quaternion.slerpQuaternions(w.q, Q0, k); b.m.quaternion.premultiply(q4.setFromAxisAngle(yAxis, (1 - k) * w.turns * 6.283)); }
        else b.m.rotateX(9 * dt);
        if (w.t === 1) { b.tw = null; next(b); }
      } else {
        b.m.position.copy(p); b.m.scale.setScalar(s); b.m.quaternion.identity();
        if (b.spot === 'hero' && !calm) { b.m.rotation.y = Math.sin(now * 1.3) * 0.2 + lean.x * 0.4; b.m.position.y += Math.sin(now * 2) * 0.02; }
      }
    }
    for (const c of cards) {
      const a = calm ? 1 : ease(Math.min(1, Math.max(0, (now - c.born - c.k * 0.12) / 0.7)));
      c.kick = Math.max(0, c.kick - dt * 5); c.no = Math.max(0, (c.no || 0) - dt * 2.5);
      c.o.position.copy(c.home); c.o.position.y -= (1 - a) * 4; c.o.position.z -= c.kick * 0.06; c.o.position.x += Math.sin(c.no * 25) * c.no * 0.06;
      c.o.rotation.set(-0.07 + lean.y * 0.16 + (1 - a) * -1.2, lean.x * 0.22 + (calm ? 0 : Math.sin(now * 0.7 + c.k) * 0.012), 0);
      for (const b of c.beans) if (b.userData.t < 1 || b.position.z > 0.13) {
        b.userData.t = Math.min(1, b.userData.t + dt * 3.4); const t = b.userData.t;
        b.position.z = 0.12 + (t < 0.7 ? (1 - (t / 0.7) ** 2) * 4 : Math.sin((t - 0.7) / 0.3 * Math.PI) * 0.35);
        b.rotation.x = (1 - t) * 7;
      }
    }
    flags.userData.p.forEach((p, i) => {
      flags.setMatrixAt(i, M.compose(p, Q.identity(), S.setScalar(flags.userData.size)));
      if (!calm) flags.setColorAt(i, tint.lerpColors(dim, warm, 0.5 + 0.5 * Math.sin(now * 2.2 - i * 0.9)));
    });
    flags.instanceMatrix.needsUpdate = true; flags.instanceColor.needsUpdate = true;
    if (party > 0) {
      party -= dt;
      bits.forEach((b, i) => { b.p.addScaledVector(b.v, dt); b.r += dt * 5; E.set(b.r, b.r * 0.7, i); conf.setMatrixAt(i, M.compose(b.p, Q.setFromEuler(E), S.setScalar(1))); });
      conf.instanceMatrix.needsUpdate = true; if (party <= 0) conf.visible = false;
    }
    R.render(scene, camera);
  }

  const api = {
    setCards, mark, glow, refuse, setDrawn, shelve, celebrate, layout, COLS,
    marks: k => cards[k] ? cards[k].marks : new Set(),
    pausa(v) { parado = v; },
    setMode(m) { mode = m; layout(); },
    drawTime: calm ? 0 : 5000, // ms: o máximo de espera entre o sorteio e a bola em destaque; onChega avisa quando ela sai do trilho
    clear() { pull = null; parado = false; setCards([]); setDrawn([]); balls.forEach(b => b && toCage(b)); shown = []; },
    begin(onLayout) { api.onLayout = onLayout; layout(); requestAnimationFrame(frame); },
    where: (k, i) => { // centro da casa na tela, usado nos testes
      const v = cards[k].o.localToWorld(new T.Vector3(-CW / 2 + G0 + (i % 5 + 0.5) * CELL, CH / 2 - GY - (Math.floor(i / 5) + 0.5) * CELL, 0)).project(camera);
      return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H];
    },
  };
  return api;
}
