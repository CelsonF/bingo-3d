# Bingo 3D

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

Quem tiver o endereço entra no salão. Também dá para criar salas: as abertas aparecem
na lista da página inicial, com o apelido de quem criou; as fechadas só abrem com o código.

O link de convite (`/?sala=ABCDE`) mostra imagem e título no WhatsApp. O endereço usado ali vem de `PUBLIC_URL`, de
`RENDER_EXTERNAL_URL` (o Render já preenche) ou do próprio pedido.

## Regras

- Cada pessoa entra com nome e apelido, escolhe suas cartelas numeradas na banca (dá para desmarcar) e aperta "Estou pronto".
  Com pelo menos duas pessoas e todas prontas, quem criou a mesa inicia a partida. Só joga quem está online.
- O tipo de jogo diz quantas cartelas cada pessoa pode levar: 1, até 2, até 3 ou até 4. Escolhe-se ao criar a sala,
  e quem inicia pode mudar na mesa.
- Ritmo entre as bolas: calmo 13 s, normal 10 s, rápido 7 s.
- No salão aberto, quem chegou primeiro é quem inicia. Se essa pessoa sair, outra assume até ela voltar.
- Quem criou a mesa pode tirar quem não ficou pronto: Tirar, depois Confirmar. A pessoa pode entrar de novo.
- O nome e o apelido aparecem para quem está na mesma mesa.
- Cartela 5x5 com centro livre. Primeiro vale a quina (linha, coluna ou diagonal, 50 pontos; o jogo para 8 s para a festa), depois a cartela cheia (200 pontos).
- Leva quem gritar primeiro. Gritar à toa bloqueia o botão por 6 segundos.
- Durante a partida e no resultado, cada pessoa pode mandar reações prontas, uma a cada 1,2 s. Não há texto livre.
- O servidor sorteia as bolas e confere os prêmios. Os pontos são só de brincadeira.

## Arquivos

- `server.js`: página, salas, sorteio e limites contra abuso
- `internet.js`: túnel público temporário
- `public/engine.js`: regras, usadas no servidor e no navegador
- `public/scene.js`: cena 3D (three.js)
- `public/fisica.js`: movimento das bolas dentro do globo
- `public/gravador.js`: estúdio para gravar a voz de uma pessoa
- `public/app.js`: telas, som e conexão
- `public/voz/`: o locutor, um áudio por número (para trocar pela sua voz, veja `voz/LEIAME.md`)
- `public/manifest.webmanifest`, `icone-*.png`, `convite.jpg`: instalar no celular e a imagem do link no WhatsApp
- `npm test`: testes das regras
