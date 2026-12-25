# A voz do locutor

Os áudios ficam em `public/voz/`: um MP3 por número (`1.mp3` a `75.mp3`) e os avisos `comeco`, `quina`, `bingo`,
`ganhou`, `falso` e `fim`. `public/voz/falas.json` guarda o texto que aparece na tela.

## Usar a sua própria voz

Grave, por exemplo, "Ene, trinta e três! Idade de Cristo, sô!" e troque `public/voz/33.mp3` pelo seu arquivo MP3.
Mude o texto em `public/voz/falas.json` se precisar e aumente `VERSAO` em `public/app.js`, para os navegadores
baixarem o áudio novo. Cada fala deve ter até uns 6 segundos.

## Gerar de novo

A voz é sintética: Supertonic 3 (© 2026 Supertone Inc., pesos em licença OpenRAIL-M, código MIT), voz de número 6.
O jeito mineiro vem do texto; o modelo não tem um sotaque mineiro próprio.
Edite `falas.json` e rode `python gerar.py 0 1 33 71` (só as chaves indicadas). Precisa de `sherpa-onnx`, `soundfile`,
`numpy`, do ffmpeg e, nesta pasta, dos modelos `sherpa-onnx-supertonic-3-tts-int8-2026-05-11` e
`sherpa-onnx-whisper-small` (releases `tts-models` e `asr-models` de k2-fsa/sherpa-onnx). Os MP3 saem em `out/`.
O Whisper escuta cada fala e o programa fica com a leitura mais clara. Depois copie os MP3 e `falas.json` para `public/voz/`.
