# A voz do locutor

Os áudios ficam em `public/voz/`: um MP3 por número (`1.mp3` a `75.mp3`) e os avisos `comeco`, `quina`, `bingo`,
`ganhou`, `falso` e `fim`. `public/voz/falas.json` guarda o texto que aparece na tela e o segundo em que acaba o
número e começa a zoeira (no ritmo rápido, só o número toca).

## Usar a sua própria voz

Grave, por exemplo, "Ene, trinta e três! Idade de Cristooo!" e troque `public/voz/33.mp3` pelo seu arquivo MP3.
Mude o texto em `public/voz/falas.json` se precisar e aumente `VERSAO` em `public/app.js`, para os navegadores
baixarem o áudio novo. Cada fala deve ter até uns 4 segundos.

## Gerar de novo

A voz é sintética: modelo Piper `pt_BR-cadu-medium`, treinado com gravações de um brasileiro em licença CC0.
Edite `falas.json` e rode `python gerar.py 0 1 33 71` (só as chaves indicadas). Precisa de `piper-tts`, `sherpa-onnx`,
`pyworld`, `soundfile`, do ffmpeg e, nesta pasta, dos modelos `vits-piper-pt_BR-cadu-medium` e
`sherpa-onnx-whisper-small` (releases `tts-models` e `asr-models` de k2-fsa/sherpa-onnx). Os MP3 saem em `out/`.
