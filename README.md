# Bingo da Quermesse

Bingo de 75 bolas em 3D, no navegador. Quem abre o endereço do servidor cai no mesmo salão e joga junto.

## Rodar na sua rede

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

    npm install
    npm start

O terminal mostra o endereço para os outros aparelhos do mesmo Wi-Fi, algo como `http://192.168.0.10:3000`.
Depois do `npm install`, funciona sem internet. Se ninguém conseguir abrir, libere a porta 3000 no firewall.
Para usar outra porta: `PORT=8080 npm start`.

## Abrir para a internet agora

    npm install
    npm run internet

O terminal mostra um endereço `https://....trycloudflare.com` para mandar a todo mundo. Usa o túnel rápido da
Cloudflare, gratuito e sem conta. O computador precisa ficar ligado, o endereço muda a cada vez e não há garantia
de estabilidade: serve para uma festa, não para um site permanente.

## Endereço fixo

1. Coloque esta pasta em um repositório do GitHub.
2. No [Render](https://render.com), escolha New > Blueprint e aponte para o repositório. O `render.yaml` já traz tudo.

No plano gratuito, o servidor dorme depois de 15 minutos sem uso e leva cerca de um minuto para acordar.
Outra hospedagem de Node com WebSocket também serve, com `npm start`. As salas ficam na memória: use uma
instância só; reiniciar encerra as partidas.

Quem tiver o endereço entra no salão. Para um grupo restrito, use a sala fechada com código.

## Regras

- Cada pessoa entra com nome e apelido, escolhe de 1 a 4 cartelas numeradas na banca e aperta "Estou pronto".
  Com pelo menos duas pessoas e todas prontas, quem criou a mesa inicia a partida. Só joga quem está online.
- No salão aberto, quem chegou primeiro é quem inicia. Para ninguém parado travar a mesa, com mais da metade pronta
  os atrasados têm 30 segundos; depois disso já dá para iniciar sem eles. Se quem inicia não fizer nada por 30 segundos,
  a vez passa para outra pessoa pronta.
- O nome e o apelido aparecem para quem está na mesma mesa.
- Cartela 5x5 com centro livre. Primeiro vale a quina (linha, coluna ou diagonal, 50 pontos), depois a cartela cheia (200 pontos).
- Leva quem gritar primeiro. Gritar à toa bloqueia o botão por 6 segundos.
- O servidor sorteia as bolas e confere os prêmios. Os pontos são só de brincadeira.

## Arquivos

- `server.js`: página, salas, sorteio e limites contra abuso
- `internet.js`: túnel público temporário
- `public/engine.js`: regras, usadas no servidor e no navegador
- `public/scene.js`: cena 3D (three.js)
- `public/app.js`: telas, som e conexão
- `public/voz/`: o locutor, um áudio por número (para trocar pela sua voz, veja `voz/LEIAME.md`)
- `npm test`: testes das regras
