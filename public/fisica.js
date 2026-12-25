/* Física das bolas dentro do globo: 75 esferas que se empurram, têm atrito e rolam de verdade.
   Passo fixo de 1/120 s, para o movimento ser igual em telas rápidas e lentas. Só contas, sem 3D: dá para testar no Node. */
(function (root, make) {
  if (typeof module === 'object') module.exports = make(); else root.Fisica = make();
})(this, () => {
  const H = 1 / 120, G = 6.2; // passo; gravidade na escala do globo (raio 1)
  const VOLTAS = 5; // correções por passo: mais voltas, monte mais firme
  /* R: raio interno do globo; r: raio da bola. Cada bola: { p, v, w, q } = posição, velocidade, giro e orientação, em vetores [x, y, z(, w)]. */
  function criar(R, r) {
    const lim = R - r, D = r * 2, bolas = new Set();
    let resto = 0;
    const nova = (p, q) => ({ p: p.slice(), v: [0, 0, 0], w: [0, 0, 0], q: q.slice(), a: p.slice(), alvo: null });
    /* Atrito no ponto de contato: tira parte do deslize e passa para o giro. n aponta da bola para o outro corpo;
       (vx, vy, vz) é a velocidade do outro corpo no contato; peso é a parte da correção que cabe a esta bola. */
    function atrito(b, nx, ny, nz, vx, vy, vz, maximo) {
      const { v, w } = b;
      // velocidade da superfície da bola no contato: v + w x (n r)
      let sx = v[0] + (w[1] * nz - w[2] * ny) * r - vx, sy = v[1] + (w[2] * nx - w[0] * nz) * r - vy, sz = v[2] + (w[0] * ny - w[1] * nx) * r - vz;
      const k = sx * nx + sy * ny + sz * nz; sx -= k * nx; sy -= k * ny; sz -= k * nz;
      const s = Math.hypot(sx, sy, sz); if (s < 1e-6) return;
      const j = Math.min(maximo, s * 2 / 7) / s; // 2/7: impulso que faz a esfera rolar sem deslizar
      sx *= -j; sy *= -j; sz *= -j;
      v[0] += sx; v[1] += sy; v[2] += sz;
      const g = 2.5 / r; // esfera maciça
      w[0] += (ny * sz - nz * sy) * g; w[1] += (nz * sx - nx * sz) * g; w[2] += (nx * sy - ny * sx) * g;
    }
    const par = [];
    function passo(giro) {
      const L = [...bolas];
      for (const b of L) {
        const { p, v, a } = b;
        v[1] -= G * H;
        if (b.alvo) { // a bola sorteada é conduzida até o copinho, empurrando as outras
          const f = b.alvo[3] * H; for (let i = 0; i < 3; i++) v[i] += ((b.alvo[i] - p[i]) * 9 - v[i]) * Math.min(1, f);
        }
        for (let i = 0; i < 3; i++) { v[i] *= 1 - 0.12 * H; a[i] = p[i]; p[i] += v[i] * H; }
        b.toque = 0;
      }
      par.length = 0; const perto = (D * 1.12) ** 2;
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
        const a = L[i].p, b = L[j].p, x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
        if (x * x + y * y + z * z < perto) par.push([L[i], L[j], 0]);
      }
      for (let k = 0; k < VOLTAS; k++) {
        for (const c of par) {
          const a = c[0].p, b = c[1].p; let x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2]; const s = Math.hypot(x, y, z);
          if (s >= D || s < 1e-9) continue;
          const e = (D - s) / 2, m = e / s; x *= m; y *= m; z *= m; c[2] += e;
          a[0] -= x; a[1] -= y; a[2] -= z; b[0] += x; b[1] += y; b[2] += z;
        }
        for (const b of L) {
          const p = b.p, s = Math.hypot(p[0], p[1], p[2]);
          if (s > lim) { const m = lim / s; b.toque += s - lim; p[0] *= m; p[1] *= m; p[2] *= m; }
        }
      }
      for (const b of L) for (let i = 0; i < 3; i++) { b.u = b.u || [0, 0, 0]; b.u[i] = b.v[i]; b.v[i] = (b.p[i] - b.a[i]) / H; }
      // quique e atrito entre as bolas
      for (const [a, b, e] of par) if (e > 0) {
        let x = b.p[0] - a.p[0], y = b.p[1] - a.p[1], z = b.p[2] - a.p[2]; const s = Math.hypot(x, y, z) || 1; x /= s; y /= s; z /= s;
        const antes = (a.u[0] - b.u[0]) * x + (a.u[1] - b.u[1]) * y + (a.u[2] - b.u[2]) * z;
        if (antes > 0.35) { const j = antes * 0.2; a.v[0] -= x * j; a.v[1] -= y * j; a.v[2] -= z * j; b.v[0] += x * j; b.v[1] += y * j; b.v[2] += z * j; }
        const f = 0.12 * e / H, vax = a.v[0] + (a.w[1] * z - a.w[2] * y) * r, vay = a.v[1] + (a.w[2] * x - a.w[0] * z) * r, vaz = a.v[2] + (a.w[0] * y - a.w[1] * x) * r;
        const vbx = b.v[0] - (b.w[1] * z - b.w[2] * y) * r, vby = b.v[1] - (b.w[2] * x - b.w[0] * z) * r, vbz = b.v[2] - (b.w[0] * y - b.w[1] * x) * r;
        const mx = (vax + vbx) / 2, my = (vay + vby) / 2, mz = (vaz + vbz) / 2;
        atrito(a, x, y, z, mx, my, mz, f); atrito(b, -x, -y, -z, mx, my, mz, f);
      }
      // quique e atrito na grade, que gira no eixo x
      for (const b of L) {
        if (b.toque > 0) {
          const p = b.p, s = Math.hypot(p[0], p[1], p[2]) || 1, x = p[0] / s, y = p[1] / s, z = p[2] / s;
          const antes = b.u[0] * x + b.u[1] * y + b.u[2] * z;
          if (antes > 0.35) for (let i = 0, n = [x, y, z]; i < 3; i++) b.v[i] -= n[i] * antes * 0.28;
          atrito(b, x, y, z, 0, -giro * p[2], giro * p[1], 0.75 * b.toque / H + 0.004);
        }
        const { v, w, q } = b, m = Math.hypot(...v); if (m > 5) for (let i = 0; i < 3; i++) v[i] *= 5 / m;
        for (let i = 0; i < 3; i++) w[i] *= 1 - 0.5 * H;
        const [x, y, z, t] = q, h = H / 2; // gira a bola
        q[0] += h * (w[0] * t + w[1] * z - w[2] * y); q[1] += h * (w[1] * t + w[2] * x - w[0] * z); q[2] += h * (w[2] * t + w[0] * y - w[1] * x); q[3] += h * (-w[0] * x - w[1] * y - w[2] * z);
        const u = Math.hypot(...q); for (let i = 0; i < 4; i++) q[i] /= u;
      }
    }
    return {
      bolas, nova, passo,
      /* Avança dt segundos; em aparelho muito lento, anda menos em vez de travar. */
      avancar(dt, giro) { resto = Math.min(resto + dt, 6 * H); while (resto >= H) { passo(giro); resto -= H; } },
    };
  }
  return { criar, H };
});
