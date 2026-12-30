# Stack-chan em português (CoreS3 genérico)

Este fork parte do `develop` oficial e acrescenta:

1. Interface em português do Brasil (`pt-BR`), com fonte que cobre acentos.
2. MOD de conversa por voz com Google Gemini Live, persona Alfred.
3. Acompanhamento de rosto pela câmera do CoreS3, sem servos.

O rosto oficial continua sendo o padrão. O rosto de gato é só uma opção no menu **Rosto**.

## Hardware

- Placa: M5Stack CoreS3 genérico (`m5stack_cores3`)
- Base: DIN Base
- Servos: nenhum (`driver.type = none`)

## Preferências

Grave Wi-Fi e driver pelas ferramentas oficiais ou pelo menu do aparelho.

- `driver.type`: `none`
- `ui.language`: `pt-BR`
- `ai.token`: chave da API Gemini (Google AI Studio). Não coloque a chave no código.

A partição NVS em `0x9000` guarda Wi-Fi e preferências. Não apague o flash inteiro se quiser preservar essas configurações.

## Gravar o firmware no Windows (esptool)

1. Instale o [esptool](https://docs.espressif.com/projects/esptool/).
2. Conecte o CoreS3 com um cabo USB de dados.
3. Descubra a porta COM no Gerenciador de Dispositivos, por exemplo `COM5`.
4. Baixe os artefatos do CI deste PR (`firmware-bundle-target-m5stack_cores3`) ou compile com `npm run build:release:m5stack_cores3` em `firmware/ports/moddable`.

Não use `erase-flash` a menos que queira perder Wi-Fi e preferências.

No diretório dos arquivos extraídos:

```bat
python -m esptool --chip esp32s3 --port COM5 --baud 921600 write-flash --flash-mode dio --flash-size 16MB --flash-freq 80m 0x0 bootloader.bin 0x8000 partition-table.bin 0x10000 xs_esp32.bin
```

Esses deslocamentos são os do build `m5stack_cores3` deste trabalho. A NVS em `0x9000` fica de fora desse comando.

Se o aparelho já está com o firmware oficial `develop` e só o host precisa ser atualizado, gravar o aplicativo em `0x10000` costuma bastar, desde que a tabela de partições seja compatível.

## Idioma

No aparelho: **Configurações → Idioma de exibição → Português (Brasil)**.

## MOD de voz

O host CoreS3 já inclui o transporte WebRTC Gemini. Depois de gravar o host:

```console
cd firmware/ports/moddable
# O host genérico usa a plataforma esp32/m5stack_cores3.
mcrun -m -p esp32/m5stack_cores3 -t build mods/examples/ptbr_gemini_voice/manifest.json
```

O `.xsa` é o arquivo XS bruto. Nesta tabela de partições do CoreS3 de 16 MB, a partição `xs` começa em `0xfa0000` e tem `0x40000` bytes. Gravar o arquivo cru nesse endereço é o procedimento correto, o mesmo que `npm run mod` faz depois de ler a tabela no aparelho:

```bat
python -m esptool --chip esp32s3 --port COM5 --baud 921600 write-flash 0xfa0000 ptbr_gemini_voice.xsa
```

Confira a tabela antes, se o aparelho já tiver outro firmware:

```bat
python -m esptool --chip esp32s3 --port COM5 read-flash 0x8000 0xc00 partition-table.bin
```

O host só registra `[main] checking mod override`. Quando o MOD carrega, não há outra linha de sucesso. Se a importação falhar, aparece `[main] MOD override unavailable`.

Para o CoreS3 genérico, compile o MOD com `-p esp32/m5stack_cores3`. `npm run mod` serve quando o dispositivo conectado é o alvo padrão do wrapper.

No Windows, o mesmo comando vale se o ambiente Moddable estiver instalado. Sem o SDK, use o instalador web oficial para o host e grave o MOD quando o `.xsa` estiver disponível nos artefatos.

Abra o menu e escolha **Falar com Alfred**.

### Modelo e plano gratuito

O MOD usa `gemini-live-1` pela Live Interactions API (WebRTC). Em 30/12/2026 a documentação oficial lista esse modelo no plano gratuito:

- [Visão geral da Live API](https://aistudio.google.com/docs/live-api)
- [Limites](https://aistudio.google.com/docs/rate-limits): 5 RPM, 65.000 TPM, 20 pedidos/dia, 5 sessões simultâneas
- [Preços](https://aistudio.google.com/docs/pricing): entrada e saída gratuitas no Free tier

## Câmera

O firmware oficial não liga a câmera no boot. O acompanhamento de rosto também fica desligado por padrão, porque iniciar a câmera logo após o boot reiniciou o CoreS3 neste teste. Para ligar, grave a preferência `camera.follow` como `on`, ou use o botão **Seguir rosto** no menu. Se a câmera falhar ou reiniciar o aparelho, a próxima inicialização deixa o acompanhamento desligado.

O MOD de voz já inclui o acompanhamento de rosto. Para usar só a câmera:

```console
npm run mod -- mods/examples/camera_face_follow/manifest.json
```

A detecção é local e aproximada (região de pele em fotos 160×120). Os olhos na tela acompanham a pessoa. Sem servos, o pescoço não se move.

## O que o CI verifica

- Biome, testes unitários e build `m5stack_cores3`
- Catálogos `pt-BR` e cobertura das fontes

A conversa real, o microfone, o alto-falante e a câmera precisam de teste no aparelho.
