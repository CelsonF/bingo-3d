/* A cena 3D da quermesse: gaiola giratória, tabuleiro, cartelas e feijões.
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
  scene.add(new T.HemisphereLight('#fff6e0', '#c98a4a', 1.5));
  const sun = new T.DirectionalLight('#fff1d6', 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.002;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  { // reflexos para o latão e as bolas
    const env = new T.Scene();
    env.background = new T.Color('#8a4a2a');
    const lamp = (c, x, y, z, w, h) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    lamp('#ffffff', -5, 6, 4, 5, 4); lamp('#ffe9b0', 6, 3, 3, 3, 5); lamp('#ff8a5a', 0, -6, 0, 12, 12); lamp('#fff', 0, 2, 8, 6, 2);
    const pm = new T.PMREMGenerator(R);
    scene.environment = pm.fromScene(env, 0.03).texture;
  }
  const std = (color, o) => new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.55, envMapIntensity: 0.35 }, o));
  const brass = std('#e0a52e', { metalness: 0.9, roughness: 0.28, envMapIntensity: 1.3 });
  const wood = std('#8a4a22', { roughness: 0.6 });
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

  /* ---------- pano de chita no fundo ---------- */
  function flower(g, x, y, r, petal, petal2, heart, turn) {
    g.save(); g.translate(x, y); g.rotate(turn);
    for (const [k, col, n] of [[1, petal, 8], [0.66, petal2, 8]]) {
      g.fillStyle = col;
      for (let i = 0; i < n; i++) {
        g.save(); g.rotate((i + (k < 1 ? 0.5 : 0)) * Math.PI * 2 / n);
        g.beginPath(); g.ellipse(0, -r * 0.6 * k, r * 0.25 * k, r * 0.42 * k, 0, 0, 7); g.fill(); g.restore();
      }
    }
    g.fillStyle = heart; g.beginPath(); g.arc(0, 0, r * 0.2, 0, 7); g.fill();
    g.fillStyle = '#8c0f22';
    for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(Math.cos(i * 0.9) * r * 0.11, Math.sin(i * 0.9) * r * 0.11, r * 0.022, 0, 7); g.fill(); }
    g.restore();
  }
  const chita = paint(1024, 1024, g => {
    g.fillStyle = '#c4122e'; g.fillRect(0, 0, 1024, 1024);
    const wrap = (x, y, r, fn) => { for (const dx of [-1024, 0, 1024]) for (const dy of [-1024, 0, 1024]) if (x + dx > -r && x + dx < 1024 + r && y + dy > -r && y + dy < 1024 + r) fn(x + dx, y + dy); };
    const leaf = (x, y, a, l) => wrap(x, y, l, (X, Y) => {
      g.save(); g.translate(X, Y); g.rotate(a); g.fillStyle = '#0f7a55';
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.3, -l * 0.5, 0, -l); g.quadraticCurveTo(-l * 0.3, -l * 0.5, 0, 0); g.fill();
      g.strokeStyle = '#3aa77c'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -8); g.lineTo(0, -l * 0.85); g.stroke(); g.restore();
    });
    const F = [[240, 250, 205, '#ffc21a', '#ff8a00', '#fff3c9', 0.2], [760, 190, 150, '#ff7fae', '#fff', '#ffc21a', 0.5], [640, 640, 215, '#fff4e2', '#ff9dbd', '#ffc21a', 0], [140, 760, 160, '#ff7fae', '#e2347a', '#fff3c9', 0.3], [960, 900, 140, '#ffc21a', '#fff', '#ff8a00', 0.1]];
    for (const [x, y, r, , , , t] of F) for (let i = 0; i < 5; i++) { const a = t + i * 1.256; leaf(x + Math.sin(a) * r * 0.7, y - Math.cos(a) * r * 0.7, a, r * 0.75); }
    for (const [x, y, r, a, b, c, t] of F) wrap(x, y, r, (X, Y) => flower(g, X, Y, r, a, b, c, t));
    for (const [x, y] of [[470, 60], [450, 430], [980, 480], [380, 960], [30, 480], [880, 400]]) wrap(x, y, 40, (X, Y) => flower(g, X, Y, 40, '#19b5b0', '#fff', '#ffc21a', x));
  });
  chita.wrapS = chita.wrapT = T.RepeatWrapping;
  const cloth = new T.Mesh(new T.PlaneGeometry(44, 26, 120, 1), new T.MeshStandardMaterial({ map: chita, roughness: 1, envMapIntensity: 0.1, color: '#c9b3b3' }));
  chita.repeat.set(5.2, 3.07);
  { // pregas do pano
    const p = cloth.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.1) * 0.28 + Math.sin(p.getX(i) * 0.83 + 1) * 0.35);
    cloth.geometry.computeVertexNormals();
  }
  cloth.position.z = -26;
  scene.add(cloth);

  /* ---------- mesa ---------- */
  const table = new T.Group();
  const top = new T.Mesh(new T.PlaneGeometry(60, 23), std('#f2a900', { roughness: 0.9, envMapIntensity: 0.15 }));
  top.rotation.x = -Math.PI / 2; top.position.z = -12.5; top.receiveShadow = true;
  const lace = new T.InstancedMesh(new T.CircleGeometry(0.42, 20), std('#fff8ea', { roughness: 0.95 }), 80);
  for (let i = 0; i < 80; i++) lace.setMatrixAt(i, new T.Matrix4().makeRotationX(-Math.PI / 2).setPosition((i - 40) * 0.72, 0.004, -23.9));
  table.add(top, lace);
  scene.add(table);
  // pano e mesa são só cenário: pintados antes, nunca escondem cartelas nem tabuleiro
  [cloth, top, lace].forEach((o, i) => { o.renderOrder = i - 3; o.material.depthWrite = false; });

  /* ---------- bandeirinhas ---------- */
  const FLAGS = 34;
  const flagShape = new T.Shape([[-0.5, 0], [0.5, 0], [0.5, -1.25], [0, -0.85], [-0.5, -1.25]].map(p => new T.Vector2(...p)));
  const flags = new T.InstancedMesh(new T.ShapeGeometry(flagShape), new T.MeshLambertMaterial({ side: T.DoubleSide }), FLAGS);
  ['#ffc21a', '#19a7a5', '#ffffff', '#ff6fa5', '#2b57c9'].forEach((c, k, all) => { for (let i = k; i < FLAGS; i += all.length) flags.setColorAt(i, new T.Color(c)); });
  flags.frustumCulled = false;
  const cord = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({ color: '#fff3d6' }));
  cord.frustumCulled = false;
  scene.add(flags, cord);

  /* ---------- gaiola ---------- */
  const globe = new T.Group(); // cabe em 3.1 x 3.0, centrado na origem
  const cage = new T.Group(); cage.position.y = 0.38;
  const CY = 0.38;
  for (let i = 0; i < 9; i++) { const m = mesh(new T.TorusGeometry(1, 0.012, 6, 72), brass); m.rotation.x = i * Math.PI / 9; cage.add(m); }
  for (const x of [-0.9, -0.62, -0.32, 0, 0.32, 0.62, 0.9]) { const m = mesh(new T.TorusGeometry(Math.sqrt(1 - x * x), x ? 0.01 : 0.022, 6, 72), brass, x); m.rotation.y = Math.PI / 2; cage.add(m); }
  for (const s of [-1, 1]) cage.add(mesh(new T.SphereGeometry(0.09, 20, 14), brass, s));
  { // manivela
    const axle = mesh(new T.CylinderGeometry(0.035, 0.035, 0.5, 12), brass, 1.2); axle.rotation.z = Math.PI / 2;
    cage.add(axle, mesh(new T.BoxGeometry(0.05, 0.42, 0.07), brass, 1.42, -0.19));
    const grip = mesh(new T.CapsuleGeometry(0.06, 0.16, 6, 14), std('#0a8f94', { roughness: 0.35 }), 1.53, -0.38); grip.rotation.z = Math.PI / 2;
    cage.add(grip);
  }
  globe.add(cage);
  for (const s of [-1, 1]) for (const z of [-1, 1]) {
    const leg = mesh(new T.CylinderGeometry(0.05, 0.07, 1.82, 12), wood, s * 1.16, -0.48, z * 0.27); leg.rotation.x = -z * 0.31; globe.add(leg);
  }
  for (const s of [-1, 1]) { globe.add(mesh(new T.CylinderGeometry(0.1, 0.1, 0.12, 18), brass, s * 1.16, CY).rotateZ(Math.PI / 2)); globe.add(mesh(new T.BoxGeometry(0.2, 0.12, 1.3), wood, s * 1.16, -1.37)); }
  globe.add(mesh(new T.BoxGeometry(2.3, 0.1, 0.34), wood, 0, -1.36, -0.25));
  { // calha por onde a bola desce
    const half = new T.CylinderGeometry(0.2, 0.2, 1.15, 20, 1, true, -Math.PI / 2, Math.PI);
    const chute = mesh(half, std('#0a8f94', { side: T.DoubleSide, roughness: 0.4 }), 0, -0.98, 0.42);
    chute.rotation.set(-Math.PI / 2 + 0.38, Math.PI, 0, 'XYZ');
    globe.add(chute, mesh(new T.CylinderGeometry(0.03, 0.03, 0.32, 10), brass, 0, -1.2, 0.2));
  }
  scene.add(globe);

  /* ---------- as 75 bolas ---------- */
  const ballGeo = new T.SphereGeometry(1, 32, 20);
  const br = 0.132;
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
    balls.push({ n, m, st: '', p: new T.Vector3(), v: new T.Vector3(), w: new T.Vector3() });
  }
  function toCage(b) {
    if (b.st === 'cage') return;
    b.st = 'cage'; b.tw = null; b.m.castShadow = false;
    do b.p.set(Math.random() - 0.5, Math.random() - 0.8, Math.random() - 0.5).multiplyScalar(1.5); while (b.p.length() > 0.84);
    b.v.set(0, 0, 0);
    globe.add(b.m); b.m.scale.setScalar(br);
    b.m.quaternion.random();
  }
  balls.forEach(b => b && toCage(b));

  const n3 = new T.Vector3(), wall = new T.Vector3(), d3 = new T.Vector3(), q4 = new T.Quaternion(), AX = new T.Vector3(1, 0, 0);
  let spin = 0;
  function physics(dt) {
    const inside = balls.filter(b => b && b.st === 'cage');
    for (const b of inside) {
      b.v.y -= 5.2 * dt; b.v.multiplyScalar(1 - 0.25 * dt); b.p.addScaledVector(b.v, dt);
      const L = b.p.length(), lim = 0.985 - br;
      if (L > lim) {
        n3.copy(b.p).divideScalar(L); b.p.copy(n3).multiplyScalar(lim);
        const vn = b.v.dot(n3); if (vn > 0) b.v.addScaledVector(n3, -1.35 * vn);
        wall.crossVectors(AX, b.p).multiplyScalar(spin);
        b.v.lerp(wall, Math.min(1, 7 * dt));
        b.w.lerp(d3.crossVectors(b.v, n3).divideScalar(-br), 0.2);
      }
    }
    const D = br * 2;
    for (let i = 0; i < inside.length; i++) for (let j = i + 1; j < inside.length; j++) {
      const a = inside[i], b = inside[j];
      d3.subVectors(b.p, a.p); const s = d3.lengthSq();
      if (s >= D * D || s < 1e-9) continue;
      const L = Math.sqrt(s); d3.divideScalar(L);
      const push = (D - L) / 2; a.p.addScaledVector(d3, -push); b.p.addScaledVector(d3, push);
      const rel = a.v.dot(d3) - b.v.dot(d3);
      if (rel > 0) { a.v.addScaledVector(d3, -rel * 0.72); b.v.addScaledVector(d3, rel * 0.72); a.w.multiplyScalar(0.96); b.w.multiplyScalar(0.96); }
    }
    for (const b of inside) {
      const s = b.w.length();
      if (s > 0.05) b.m.quaternion.premultiply(q4.setFromAxisAngle(n3.copy(b.w).divideScalar(s), Math.min(s, 14) * dt));
      b.m.position.set(b.p.x, b.p.y + CY, b.p.z);
    }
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
        g.fillStyle = '#e8cf9c'; g.beginPath(); g.arc(X(x), Y(y), 50, 0, 7); g.fill();
        g.fillStyle = '#a07b45'; g.font = `52px ${FONT}`; g.fillText(n, X(x), Y(y) + 4);
      }
    }),
  }));
  face.position.z = -0.09;
  board.add(face);
  for (const s of [-1, 1]) board.add(mesh(new T.CylinderGeometry(0.06, 0.06, 14, 8), std('#e8cf9c'), s * 7, 9.8, -0.3, false));
  scene.add(board);

  /* ---------- cartelas e feijões ---------- */
  const CW = 5, CH = 5.95, PX = 150, G0 = 0.2, GY = 1.14, CELL = 0.92;
  const beanGeo = new T.SphereGeometry(1, 20, 14);
  { // o feijão é uma esfera curvada
    const p = beanGeo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setXYZ(i, x * 0.27, p.getY(i) * (0.17 - 0.02 * x) + 0.09 * x * x - 0.03, p.getZ(i) * 0.13); }
    beanGeo.computeVertexNormals();
  }
  const beanMat = std('#7a1f1a', { roughness: 0.25, envMapIntensity: 0.9 });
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
    g.fillStyle = '#c4122e'; g.fillRect(0, 0, W, GY * PX - 12);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 25; i++) {
      const col = i % 5, row = Math.floor(i / 5), s = CELL * PX;
      const x = (G0 + col * CELL) * PX, y = (GY + row * CELL) * PX, X = x + s / 2, Y = y + s / 2;
      if (row === 0) {
        g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(X, 80, 62, 0, 7); g.fill();
        g.fillStyle = COLS[col]; g.font = `96px ${FONT}`; g.fillText(LETTERS[col], X, 85);
      }
      const on = c.marks.has(i);
      g.fillStyle = c.win.has(i) ? '#ffb400' : on ? '#ffe08a' : '#ffffff'; g.fillRect(x + 3, y + 3, s - 6, s - 6);
      g.strokeStyle = '#d9b98a'; g.lineWidth = 3; g.strokeRect(x + 3, y + 3, s - 6, s - 6);
      if (c.nums[i]) { g.fillStyle = '#26100c'; g.font = `78px ${FONT}`; g.fillText(c.nums[i], X, Y + 5); }
      else flower(g, X, Y, s * 0.47, '#e2347a', '#ff9dbd', '#ffc21a', 0);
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
      const shade = new T.Mesh(new T.ShapeGeometry(rr(CW + 0.2, CH + 0.2, 0.25)), new T.MeshBasicMaterial({ color: '#4a1500', transparent: true, opacity: 0.28 }));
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
      b.position.set(-CW / 2 + G0 + (i % 5 + 0.7) * CELL, CH / 2 - GY - (Math.floor(i / 5) + 0.83) * CELL, 0.12);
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
      g = wide ? { x: W * 0.02, y: H * 0.1, w: W * 0.5, h: H * 0.82 } : { x: W * 0.12, y: 52, w: W * 0.76, h: H * 0.3 };
      b = { x: wide ? W * 0.05 : 0, y: -H * 0.8, w: W * 0.5, h: 100 };
      call = { x: g.x + g.w / 2, y: g.y, w: 10, h: 10 }; k = { x: 0, y: H * 1.5, w: W, h: H * 0.3 };
    } else if (wide) {
      const L = Math.min(W * 0.47, 720);
      b = { x: 18, y: top, w: L - 18, h: Math.min(h * 0.42, (L - 18) * 0.35) };
      const y = b.y + b.h + 12, rest = H - bot - y;
      g = { x: 14, y, w: L * 0.44, h: rest };
      call = { x: 14 + L * 0.46, y, w: L * 0.54 - 14, h: rest };
      k = { x: L + 16, y: top, w: W - L - 32, h };
    } else {
      g = { x: 8, y: top, w: W * 0.42, h: h * 0.27 };
      call = { x: W * 0.45, y: top, w: W * 0.55 - 10, h: h * 0.27 };
      b = { x: 10, y: top + h * 0.285, w: W - 20, h: Math.min(h * 0.2, (W - 20) * 0.35) };
      const y = b.y + b.h + 12; k = { x: 8, y, w: W - 16, h: H - bot - y };
    }
    place(globe, g, 14, 3.35, 2.95); place(board, b, 17, 16.9, 5.9);
    tableY = globe.position.y - 1.43 * globe.scale.x; table.position.y = tableY;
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
    // bandeirinhas
    const pts = [], sag = low ? 14 : 30, waves = wide ? 3 : 2, size = unit(20) * (low ? 20 : wide ? 32 : 24);
    flags.userData = { size, p: [] };
    for (let i = 0; i <= 90; i++) { const u = i / 90, f = (u * waves) % 1; pts.push(at(-10 + u * (W + 20), (low ? 30 : 44) + sag * 4 * f * (1 - f), 20)); }
    cord.geometry.setFromPoints(pts);
    for (let i = 0; i < FLAGS; i++) flags.userData.p.push(pts[Math.round((i + 0.5) / FLAGS * 90)]);
    rects = { globe: g, board: b, call, cards: k, wide, low };
    const ball = Math.min(call.h * (wide ? 0.4 : 0.5), call.w * 0.42, 150);
    rects.ball = ball;
    api.onLayout && api.onLayout(rects);
  }

  /* ---------- caminho da bola: gaiola, calha, destaque, tabuleiro ---------- */
  const tmp = new T.Vector3(), Q0 = new T.Quaternion(), yAxis = new T.Vector3(0, 1, 0);
  const spots = {
    hole: () => [globe.localToWorld(tmp.set(0, -0.72, 0)), br * globe.scale.x],
    chute: () => [globe.localToWorld(tmp.set(0, -1.06, 0.95)), br * globe.scale.x],
    hero: () => [at(rects.call.x + rects.ball / 2 + 4, rects.call.y + rects.ball / 2 + 6, 9, tmp), rects.ball / 2 * unit(9)],
    board: n => { const [x, y] = slot(n); return [board.localToWorld(tmp.set(x, y, 0.1)), 0.46 * board.scale.x]; },
  };
  const go = (b, steps) => { scene.attach(b.m); b.st = 'out'; b.m.castShadow = true; b.steps = steps; next(b); };
  function next(b) {
    const s = b.steps.shift(); if (!s) return;
    b.spot = s[0]; b.tw = { t: 0, dur: s[1], turns: s[2] || 0, arc: s[3] || 0, p: b.m.position.clone(), s: b.m.scale.x, q: b.m.quaternion.clone() };
  }
  let shown = [];
  function setDrawn(list, instant) {
    if (list.length < shown.length || list.some((n, i) => i < shown.length && shown[i] !== n)) { balls.forEach(b => b && toCage(b)); shown = []; }
    const fresh = list.slice(shown.length), last = list[list.length - 1];
    if (fresh.length > 1 || instant) {
      for (const n of list) go(balls[n], [[n === last ? 'hero' : 'board', 0.01]]);
    } else if (fresh.length) {
      const prev = balls[shown[shown.length - 1]];
      if (prev) go(prev, [['board', 0.8, 1, 0.5]]);
      go(balls[last], calm ? [['hero', 0.01]] : [['hole', 0.25], ['chute', 0.4], ['hero', 0.65, 2, 0.35]]);
    }
    shown = list.slice();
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
    const dt = Math.min(0.12, (ms - prev) / 1000 || 0.016), pd = Math.min(0.033, dt); prev = ms; now += dt;
    if (canvas.clientWidth !== W || canvas.clientHeight !== H) layout();
    spin += ((calm ? 0 : mode === 'still' ? 0.25 : 2.1) - spin) * Math.min(1, dt * 1.5);
    cage.rotation.x += spin * dt;
    physics(pd / 2); physics(pd / 2);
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
      E.set(calm ? 0 : Math.sin(now * 1.6 + i * 0.7) * 0.3, 0, calm ? 0 : Math.sin(now * 0.9 + i) * 0.05);
      flags.setMatrixAt(i, M.compose(p, Q.setFromEuler(E), S.setScalar(flags.userData.size)));
    });
    flags.instanceMatrix.needsUpdate = true;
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
    setMode(m) { mode = m; layout(); },
    clear() { setCards([]); setDrawn([]); balls.forEach(b => b && toCage(b)); shown = []; },
    begin(onLayout) { api.onLayout = onLayout; layout(); requestAnimationFrame(frame); },
    where: (k, i) => { // centro da casa na tela, usado nos testes
      const v = cards[k].o.localToWorld(new T.Vector3(-CW / 2 + G0 + (i % 5 + 0.5) * CELL, CH / 2 - GY - (Math.floor(i / 5) + 0.5) * CELL, 0)).project(camera);
      return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H];
    },
  };
  return api;
}
