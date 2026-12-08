# Nexus Erx — Bot para Grupo de WhatsApp

Bot com os comandos que você pediu:

- **!figurinha** — cria figurinha de foto ou vídeo curto (responda a foto/vídeo com o comando, ou mande a foto com `!figurinha` na legenda)
- **!fechar** / **!abrir** — fecha e abre o grupo (só admin do grupo)
- **!saudio** — manda um vídeo, ou responda um vídeo com `!saudio`, e o bot devolve só o áudio dele em MP3. Figurinha do WhatsApp não tem som (o formato webp não guarda áudio), então o áudio vem separado por esse comando.
- **!baixar <link>** — baixa vídeo de TikTok, Instagram, YouTube, Facebook e Kwai e manda no grupo
- **Download automático** — se alguém mandar um link de vídeo no grupo, o bot baixa sozinho e manda o vídeo (dá pra desligar em `config.js`)
- **!menu** — mostra todos os comandos
- **!ping** — testa se o bot está online

## Proteção do grupo

- **🛡️ Anti-link (ligado por padrão)** — apaga na hora qualquer link mandado por quem NÃO é admin e avisa a pessoa. Admin pode mandar link normal.
  - Link de vídeo (TikTok, Instagram, YouTube, Facebook, Kwai) é permitido, porque o bot baixa ele. O resto é apagado.
  - Liga/desliga no grupo: `!antilink on` / `!antilink off` (só admin)
- **🌊 Anti-flood (ligado por padrão)** — se alguém mandar mais de 5 mensagens em 10 segundos, o bot apaga as mensagens extras e avisa.
  - Liga/desliga no grupo: `!antiflood on` / `!antiflood off` (só admin)
- **3 avisos = remoção** — cada vez que a pessoa quebra uma regra (link ou flood), ela ganha 1 aviso. No 3º aviso, o bot remove ela do grupo. Pra mudar, edite `maxWarnings` em `config.js` (0 = nunca remove, só apaga e avisa).
- **Pra apagar e remover, o bot precisa ser admin do grupo.** Sem admin ele só avisa, não consegue apagar.

## Como colocar pra rodar (PC)

Você precisa deixar o bot ligado num computador ou celular pra ele responder. O jeito mais fácil é no PC:

### 1. Instalar o que falta
- **Node.js 18 ou mais novo:** https://nodejs.org — baixe a versão LTS e instale
- **yt-dlp** (para baixar vídeos): https://github.com/yt-dlp/yt-dlp — baixe o `yt-dlp.exe` no Windows e deixe na mesma pasta do bot, ou instale com `pip install yt-dlp`
- **ffmpeg** (para figurinha de vídeo): https://ffmpeg.org/download.html — no Windows, baixe e coloque na pasta do bot ou no PATH

### 2. Instalar o bot
```bash
npm install
```

### 3. Ligar e conectar o WhatsApp
```bash
npm start
```
Vai aparecer um QR Code no terminal. No celular, abra o WhatsApp:
**Configurações > Aparelhos conectados > Conectar um aparelho** e escaneie o QR.

Depois disso o bot já está no seu WhatsApp. Adicione esse número no grupo que você quer e dê admin pra ele, senão o `!fechar` e o `!abrir` não funcionam.

### 4. Usar no grupo
```
!menu
!figurinha   (respondendo uma foto)
!fechar
!abrir
!baixar https://vt.tiktok.com/...
```

## No celular (Android, com Termux) — Nexus Erx

É assim que você vai rodar, já que vai usar no celular:

1. Baixe o **Termux** na Play Store (ou F-Droid)
2. Baixe essa pasta do bot pro celular e descompacte, ou copie os arquivos pra uma pasta chamada `nexus-erx`
3. No Termux, rode um por um:
```bash
pkg update && pkg upgrade -y
pkg install nodejs git ffmpeg python -y
pip install yt-dlp
cd nexus-erx
npm install
npm start
```
4. Vai aparecer um QR Code na tela. No WhatsApp: **Configurações > Aparelhos conectados > Conectar um aparelho** e escaneie.
5. Pronto! Deixe o Termux aberto em segundo plano. Se fechar o Termux ou reiniciar o celular, rode `npm start` de novo.

Atenção: no celular o bot só responde enquanto o Termux estiver rodando. E precisa de internet, claro.

## Configurar

Edite o arquivo `config.js`:
- `botName` — nome que aparece no `!menu`
- `prefix` — o `!` dos comandos, pode trocar por `.` ou `/`
- `autoBaixar` — `true` baixa vídeo sozinho quando mandam link, `false` só baixa com `!baixar`
- `maxVideoMB` — tamanho máximo do vídeo baixado
- `antiLink` / `antiFlood` — `true` liga, `false` desliga
- `floodMaxMessages` / `floodWindowSeg` — ex: 5 mensagens em 10 segundos = flood
- `maxWarnings` — quantos avisos antes de remover (3 por padrão, 0 = nunca remove)

## Aviso importante

Este bot usa uma conexão **não oficial** (biblioteca Baileys, igual ao WhatsApp Web). O WhatsApp pode banir o número que roda o bot, principalmente se ele mandar muita mensagem.

Por isso:
- Use de preferência um **número secundário**, não o seu número principal
- Não use para spam
- Se o WhatsApp desconectar, apague a pasta `auth/` e rode `npm start` de novo para escanear outro QR

Não existe bot oficial do WhatsApp para grupo comum — a API oficial da Meta só funciona para empresas e não entra em grupo desse jeito. Por isso todo bot de grupo usa esse método não oficial.
