/* npm run internet: liga o bingo neste computador e abre um endereço público temporário.
   Usa o túnel rápido e gratuito da Cloudflare, sem conta. Fechar esta janela encerra o jogo. */
process.env.PORT = process.env.PORT || '3000';
require('./server.js');

(async () => {
  let cf;
  try { cf = await import('cloudflared'); } catch {
    console.error('\nFalta instalar o túnel. Rode: npm install');
    process.exit(1);
  }
  console.log('\nAbrindo o endereço público (na primeira vez baixa o programa do túnel)…');
  await cf.install(cf.bin, {});
  const tunnel = cf.Tunnel.quick(`http://localhost:${process.env.PORT}`);
  const slow = setTimeout(() => console.log('Está demorando. Confira a internet ou se a rede bloqueia o cloudflared.'), 30000);
  tunnel.once('url', url => {
    clearTimeout(slow);
    process.env.PUBLIC_URL = url;
    console.log(`\n  Mande este endereço para todo mundo:\n\n  ${url}\n\n  Ele vale enquanto esta janela estiver aberta. Ctrl+C encerra.\n`);
  });
  tunnel.on('error', e => console.error('Erro no túnel:', e.message));
  tunnel.on('exit', code => { console.error('O túnel fechou.'); process.exit(code || 0); });
  process.on('SIGINT', () => { tunnel.stop(); process.exit(0); });
})().catch(e => { console.error('Não consegui abrir o túnel:', e.message); process.exit(1); });
