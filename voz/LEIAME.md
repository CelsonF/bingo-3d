# A voz do locutor

Os áudios ficam em `public/voz/`: um MP3 por número (`1.mp3` a `75.mp3`) e os avisos `comeco`, `quina`, `bingo`,
`ganhou`, `falso` e `fim`, mais as risadas `risada`, `gargalhada` e `deboche`. `public/voz/falas.json` guarda o texto que aparece na tela.

## De onde vem a voz de agora

Os avisos, as risadas e os números 7, 22, 33 e 71 são gravações de uma pessoa, usadas com a autorização dela só neste
jogo. Os outros números foram gerados por computador a partir dessas gravações, com o VoxCPM2 (OpenBMB,
licença Apache 2.0). As gravações originais não ficam no repositório. Não reaproveite esta voz em outra coisa.

## Usar uma voz humana

Na página inicial, toque em "Ajustar a voz". Dá para ouvir cada frase como está no jogo, marcar o que precisa melhorar
e gravar de novo: 81 frases e três risadas. O texto pode ser mudado. As "frases para treinar a voz" têm todos os sons do
português do Brasil e não tocam no jogo: vão no arquivo só para gerar números novos com a mesma voz.
As risadas são opcionais: a curta toca com a reação 😂, a gargalhada no bingo e a de deboche no alarme falso.
As gravações já tocam no aparelho de quem gravou. Para valer para todo mundo, toque em "Baixar gravações" e rode aqui:

    python instalar.py vozes-do-bingo.zip

Ele troca os MP3 em `public/voz/`, acerta os textos e aumenta `VERSAO` em `public/app.js`, para os navegadores baixarem
o áudio novo. Frase que não foi gravada continua com a voz sintética. Precisa do ffmpeg. O microfone só funciona em
endereço `https` ou em `localhost`. Use só vozes de quem concordou em gravar.

## Gerar uma frase com o locutor sintético antigo

Serve para trocar uma frase sem ninguém gravar, mas a voz será outra: Supertonic 3 (© 2026 Supertone Inc., pesos em licença OpenRAIL-M, código MIT), voz de número 6.
O jeito mineiro vem do texto; o modelo não tem um sotaque mineiro próprio.
Edite `falas.json` e rode `python gerar.py 0 1 33 71` (só as chaves indicadas). Precisa de `sherpa-onnx`, `soundfile`,
`numpy`, do ffmpeg e, nesta pasta, dos modelos `sherpa-onnx-supertonic-3-tts-int8-2026-05-11` e
`sherpa-onnx-whisper-small` (releases `tts-models` e `asr-models` de k2-fsa/sherpa-onnx). Os MP3 saem em `out/`.
O Whisper escuta cada fala e o programa fica com a leitura mais clara. Depois copie os MP3 e `falas.json` para `public/voz/`.
