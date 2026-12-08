/**
 * Bot para grupo de WhatsApp
 * - !figurinha / !sticker : cria figurinha de foto ou vídeo curto
 * - !fechar / !abrir     : fecha e abre o grupo (só admin)
 * - !baixar <link>       : baixa vídeo de TikTok, Instagram, YouTube, Facebook, Kwai
 * - Baixa sozinho links de vídeo mandados no grupo (ligar/desligar em config.js)
 * - Anti-link: apaga link de quem não é admin (exceto link de vídeo, que o bot baixa)
 * - Anti-flood: apaga mensagens de quem manda muitas mensagens seguidas
 *   e remove do grupo depois de 3 avisos (config.js: maxWarnings)
 * - !saudio: manda um vídeo (ou responde um vídeo) e o bot devolve só o áudio
 *   Figurinha do WhatsApp não tem som — o formato webp não guarda áudio —
 *   então o !saudio é o jeito de aproveitar o som do vídeo.
 *
 * Como rodar: npm install  ->  npm start  ->  escaneie o QR no WhatsApp
 * Precisa do yt-dlp instalado para baixar vídeos: https://github.com/yt-dlp/yt-dlp
 * Precisa do ffmpeg instalado para figurinha de vídeo (já vem na maioria dos PCs).
 *
 * AVISO: este bot usa conexão não oficial (Baileys / WhatsApp Web).
 * O WhatsApp pode banir o número. Use de preferência um número secundário,
 * não o seu número principal, e não abuse de spam.
 */
const fs = require("fs");
const path = require("path");
const { execFile, spawn } = require("child_process");
const makeWASocket = require("@whiskeysockets/baileys").default;
const { useMultiFileAuthState, DisconnectReason, downloadMediaMessage } = require("@whiskeysockets/baileys");
const qrcode = require("qrcode-terminal");
const sharp = require("sharp");
const config = require("./config");

const TEMP = path.join(__dirname, "temp");
if (!fs.existsSync(TEMP)) fs.mkdirSync(TEMP, { recursive: true });
if (!fs.existsSync(path.join(__dirname, "auth"))) fs.mkdirSync(path.join(__dirname, "auth"), { recursive: true });

const VIDEO_DOMAINS = ["tiktok.com", "vt.tiktok.com", "instagram.com", "instagr.am", "youtube.com", "youtu.be", "facebook.com", "fb.watch", "kwai.com", "kuaishou.com"];
const LINK_RE = /(https?:\/\/[^\s]+)/gi;
// Liga/desliga em tempo real com !antilink on/off e !antiflood on/off (só admin)
let antiLinkOn = config.antiLink;
let antiFloodOn = config.antiFlood;
// Avisos e flood por grupo+usuário: "grupo@jid|usuario@jid" -> {count, lastWarn}
const warnings = new Map();
const floodLog = new Map();
const lastWarnAt = new Map();

function isVideoLink(text) {
  const links = text.match(LINK_RE) || [];
  return links.find((l) => VIDEO_DOMAINS.some((d) => l.includes(d)));
}
function run(cmd, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, maxBuffer: 20 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(stderr || err.message));
      resolve(stdout);
    });
  });
}
async function isAdmin(sock, groupJid, userJid) {
  try {
    const meta = await sock.groupMetadata(groupJid);
    const p = meta.participants.find((x) => x.id === userJid);
    return p && (p.admin === "admin" || p.admin === "superadmin");
  } catch { return false; }
}
function reply(sock, msg, text) {
  return sock.sendMessage(msg.key.remoteJid, { text }, { quoted: msg });
}
async function deleteMsg(sock, msg) {
  try { await sock.sendMessage(msg.key.remoteJid, { delete: msg.key }); return true; }
  catch (e) { console.error("Não consegui apagar a mensagem (o bot precisa ser admin):", e.message); return false; }
}
function mentionName(jid) { return "@" + jid.split("@")[0]; }
async function warnAndMaybeRemove(sock, msg, reason) {
  const jid = msg.key.remoteJid;
  const sender = msg.key.participant || msg.key.remoteJid;
  const key = `${jid}|${sender}`;
  const now = Date.now();
  // Não avisa 2x seguidas em menos de 30s, senão o bot vira spam
  const last = lastWarnAt.get(key) || 0;
  const w = (warnings.get(key) || 0) + 1;
  warnings.set(key, w);
  if (now - last > 30000) {
    lastWarnAt.set(key, now);
    const rest = config.maxWarnings > 0 ? ` (${w}/${config.maxWarnings} avisos)` : "";
    await sock.sendMessage(jid, {
      text: `⚠️ ${mentionName(sender)} ${reason}${rest}\nO bot precisa ser admin do grupo pra apagar e remover.`,
      mentions: [sender],
    });
  }
  if (config.maxWarnings > 0 && w >= config.maxWarnings) {
    warnings.set(key, 0);
    try {
      await sock.groupParticipantsUpdate(jid, [sender], "remove");
      await sock.sendMessage(jid, { text: `🚫 ${mentionName(sender)} foi removido por quebrar as regras ${config.maxWarnings} vezes.`, mentions: [sender] });
    } catch (e) {
      await sock.sendMessage(jid, { text: "❌ Queria remover, mas não consegui. Dá admin pro bot no grupo." });
    }
  }
}
function hasBlockedLink(text) {
  const links = text.match(LINK_RE) || [];
  if (!links.length) return false;
  // Link de vídeo é permitido, porque o bot baixa ele. O resto é bloqueado.
  return links.some((l) => !VIDEO_DOMAINS.some((d) => l.includes(d)));
}
function checkFlood(jid, sender) {
  const key = `${jid}|${sender}`;
  const now = Date.now();
  const windowMs = config.floodWindowSeg * 1000;
  const times = (floodLog.get(key) || []).filter((t) => now - t < windowMs);
  times.push(now);
  floodLog.set(key, times);
  return times.length > config.floodMaxMessages;
}

// ---------- Figurinha ----------
async function makeSticker(sock, msg, mediaMsg) {
  const buf = await downloadMediaMessage(mediaMsg, "buffer", {});
  const type = mediaMsg.message?.imageMessage ? "image" : "video";
  const id = Date.now();
  if (type === "image") {
    const out = path.join(TEMP, `sticker-${id}.webp`);
    await sharp(buf).resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 80 }).toFile(out);
    await sock.sendMessage(msg.key.remoteJid, { sticker: fs.readFileSync(out) }, { quoted: msg });
    fs.unlinkSync(out);
  } else {
    const input = path.join(TEMP, `in-${id}.mp4`);
    const out = path.join(TEMP, `sticker-${id}.webp`);
    fs.writeFileSync(input, buf);
    // Vídeo curto -> webp animado 512x512, no máximo 10s
    await run("ffmpeg", ["-y", "-i", input, "-t", String(config.maxStickerVideoSeg), "-vf", "scale=512:512:force_original_aspect_ratio=decrease,fps=15,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black@0", "-loop", "0", "-an", "-c:v", "libwebp", out]);
    await sock.sendMessage(msg.key.remoteJid, { sticker: fs.readFileSync(out) }, { quoted: msg });
    fs.unlinkSync(input); fs.unlinkSync(out);
  }
}

// ---------- Áudio do vídeo (!saudio) ----------
async function makeAudio(sock, msg, mediaMsg) {
  const buf = await downloadMediaMessage(mediaMsg, "buffer", {});
  const id = Date.now();
  const input = path.join(TEMP, `audio-in-${id}.mp4`);
  const out = path.join(TEMP, `audio-${id}.mp3`);
  fs.writeFileSync(input, buf);
  try {
    await run("ffmpeg", ["-y", "-i", input, "-t", String(config.maxAudioSeg), "-vn", "-ar", "44100", "-ac", "2", "-b:a", "128k", out]);
  } catch (e) {
    fs.unlinkSync(input);
    throw new Error("sem-audio");
  }
  fs.unlinkSync(input);
  await sock.sendMessage(msg.key.remoteJid, { audio: fs.readFileSync(out), mimetype: "audio/mpeg", fileName: `audio-${id}.mp3` }, { quoted: msg });
  fs.unlinkSync(out);
}

// ---------- Baixar vídeo ----------
async function baixarVideo(sock, msg, url) {
  const id = Date.now();
  const outTemplate = path.join(TEMP, `video-${id}.%(ext)s`);
  await reply(sock, msg, "⬇️ Baixando o vídeo, só um segundo...");
  try {
    await run("yt-dlp", ["-f", "mp4[height<=720]/best[height<=720]/best", "--no-playlist", "--max-filesize", `${config.maxVideoMB}M`, "-o", outTemplate, url]);
  } catch (e) {
    return reply(sock, msg, "❌ Não consegui baixar esse vídeo. Pode ser link privado, sem permissão, ou o yt-dlp não está instalado.\n\nInstale o yt-dlp e tente de novo: https://github.com/yt-dlp/yt-dlp");
  }
  const file = fs.readdirSync(TEMP).find((f) => f.startsWith(`video-${id}.`));
  if (!file) return reply(sock, msg, "❌ Baixei, mas não achei o arquivo do vídeo.");
  const full = path.join(TEMP, file);
  const sizeMB = fs.statSync(full).size / 1024 / 1024;
  if (sizeMB > config.maxVideoMB) { fs.unlinkSync(full); return reply(sock, msg, `❌ Vídeo muito grande (${sizeMB.toFixed(0)}MB). Limite: ${config.maxVideoMB}MB.`); }
  await sock.sendMessage(msg.key.remoteJid, { video: fs.readFileSync(full), caption: `🎬 Vídeo baixado\n🔗 ${url}`, mimetype: "video/mp4" }, { quoted: msg });
  fs.unlinkSync(full);
}

const MENU = `🤖 *${config.botName}*
Prefixo: *${config.prefix}*

*Figurinhas*
${config.prefix}figurinha — responda uma foto/vídeo com esse comando
${config.prefix}sticker — mesmo que figurinha
${config.prefix}saudio — responda um vídeo e o bot devolve só o áudio dele
(Figurinha não tem som no WhatsApp, por isso o áudio vem separado com !saudio)

*Grupo (só admin)*
${config.prefix}fechar — só admins podem falar
${config.prefix}abrir — todo mundo pode falar
${config.prefix}antilink on/off — liga/desliga o anti-link
${config.prefix}antiflood on/off — liga/desliga o anti-flood

*Proteção (automática, só vale pra quem não é admin)*
🛡️ Anti-link: ${antiLinkOn ? "LIGADO" : "DESLIGADO"} — apaga link e avisa. Link de vídeo é permitido, porque o bot baixa ele.
🌊 Anti-flood: ${antiFloodOn ? "LIGADO" : "DESLIGADO"} — apaga mensagens de quem manda mais de ${config.floodMaxMessages} mensagens em ${config.floodWindowSeg}s.
${config.maxWarnings > 0 ? `Depois de ${config.maxWarnings} avisos, a pessoa é removida do grupo.` : "Não remove ninguém, só apaga e avisa."}

*Vídeos*
${config.prefix}baixar <link> — baixa vídeo de TikTok, Instagram, YouTube, Facebook e Kwai
Ex: ${config.prefix}baixar https://vt.tiktok.com/...

${config.autoBaixar ? "✅ Download automático de links de vídeo no grupo: LIGADO" : "⏸️ Download automático: DESLIGADO (edite config.js)"}

*Outros*
${config.prefix}menu — mostra este menu
${config.prefix}ping — testa se o bot está online`;

async function handleMessage(sock, msg) {
  if (!msg.message || msg.key.fromMe) return;
  const jid = msg.key.remoteJid;
  const isGroup = jid.endsWith("@g.us");
  const text = msg.message.conversation || msg.message.extendedTextMessage?.text || msg.message.imageMessage?.caption || msg.message.videoMessage?.caption || "";
  const sender = msg.key.participant || msg.key.remoteJid;

  // 0) Proteção do grupo — só vale pra quem NÃO é admin. Admin pode tudo.
  if (isGroup) {
    const senderIsAdmin = await isAdmin(sock, jid, sender);
    if (!senderIsAdmin) {
      if (antiLinkOn && !text.startsWith(config.prefix) && hasBlockedLink(text)) {
        await deleteMsg(sock, msg);
        await warnAndMaybeRemove(sock, msg, "link não é permitido no grupo.");
        return;
      }
      if (antiFloodOn && checkFlood(jid, sender)) {
        await deleteMsg(sock, msg);
        await warnAndMaybeRemove(sock, msg, `para de flood! Máximo ${config.floodMaxMessages} mensagens em ${config.floodWindowSeg} segundos.`);
        return;
      }
    }
  }

  // 1) Download automático de link de vídeo mandado no grupo
  if (config.autoBaixar && isGroup && !text.startsWith(config.prefix)) {
    const link = isVideoLink(text);
    if (link) { baixarVideo(sock, msg, link).catch((e) => console.error(e)); return; }
  }
  if (!text.startsWith(config.prefix)) return;

  const [cmdRaw, ...args] = text.slice(config.prefix.length).trim().split(/\s+/);
  const cmd = (cmdRaw || "").toLowerCase();

  try {
    if (cmd === "menu" || cmd === "ajuda" || cmd === "help") return reply(sock, msg, MENU);
    if (cmd === "ping") return reply(sock, msg, "🏓 Online!");

    if (cmd === "figurinha" || cmd === "sticker" || cmd === "fig") {
      const quoted = msg.message.extendedTextMessage?.contextInfo?.quotedMessage;
      const target = quoted ? { message: quoted, key: msg.key } : msg;
      if (!target.message?.imageMessage && !target.message?.videoMessage) {
        return reply(sock, msg, "📸 Manda uma foto ou vídeo curto, ou responda uma foto/vídeo com *!figurinha*");
      }
      await reply(sock, msg, "✨ Fazendo sua figurinha...");
      return makeSticker(sock, msg, target);
    }

    if (cmd === "saudio" || cmd === "audio" || cmd === "som") {
      const quoted = msg.message.extendedTextMessage?.contextInfo?.quotedMessage;
      const target = quoted ? { message: quoted, key: msg.key } : msg;
      if (!target.message?.videoMessage && !target.message?.audioMessage) {
        return reply(sock, msg, "🎬 Manda um vídeo, ou responda um vídeo com *!saudio*, que eu devolvo só o áudio dele.");
      }
      await reply(sock, msg, "🎵 Tirando o áudio do vídeo...");
      try {
        return await makeAudio(sock, msg, target);
      } catch (e) {
        if (e.message === "sem-audio") return reply(sock, msg, "❌ Esse vídeo não tem áudio pra extrair.");
        throw e;
      }
    }

    if (cmd === "fechar" || cmd === "abrir") {
      if (!isGroup) return reply(sock, msg, "Esse comando só funciona em grupo.");
      if (!(await isAdmin(sock, jid, sender))) return reply(sock, msg, "⛔ Só admin do grupo pode usar esse comando.");
      await sock.groupSettingUpdate(jid, cmd === "fechar" ? "announcement" : "not_announcement");
      return reply(sock, msg, cmd === "fechar" ? "🔒 Grupo fechado! Só admins podem falar agora." : "🔓 Grupo aberto! Todo mundo pode falar.");
    }

    if (cmd === "antilink" || cmd === "antiflood") {
      if (!isGroup) return reply(sock, msg, "Esse comando só funciona em grupo.");
      if (!(await isAdmin(sock, jid, sender))) return reply(sock, msg, "⛔ Só admin do grupo pode usar esse comando.");
      const on = (args[0] || "").toLowerCase();
      if (on !== "on" && on !== "off") return reply(sock, msg, `Usa assim: *${config.prefix}${cmd} on* ou *${config.prefix}${cmd} off*`);
      if (cmd === "antilink") { antiLinkOn = on === "on"; return reply(sock, msg, antiLinkOn ? "🛡️ Anti-link LIGADO! Link de quem não é admin vai ser apagado. Link de vídeo continua permitido." : "🛡️ Anti-link DESLIGADO!"); }
      antiFloodOn = on === "on"; return reply(sock, msg, antiFloodOn ? `🌊 Anti-flood LIGADO! Máximo ${config.floodMaxMessages} mensagens em ${config.floodWindowSeg}s.` : "🌊 Anti-flood DESLIGADO!");
    }

    if (cmd === "baixar" || cmd === "video" || cmd === "download") {
      const url = args[0] || isVideoLink(text);
      if (!url) return reply(sock, msg, `🔗 Manda assim: *${config.prefix}baixar <link do vídeo>*\nEx: ${config.prefix}baixar https://www.tiktok.com/@...`);
      return baixarVideo(sock, msg, url);
    }
  } catch (e) {
    console.error(e);
    return reply(sock, msg, "❌ Deu erro aqui. Tenta de novo, e se continuar, me avisa o comando que você usou.");
  }
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState("auth");
  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: false,
    logger: require("pino")({ level: "silent" }),
    browser: ["Nexus Erx", "Chrome", "1.0"],
  });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", (u) => {
    const { connection, lastDisconnect, qr } = u;
    if (qr) { console.log("\n📱 Escaneie o QR no WhatsApp: Aparelhos conectados > Conectar um aparelho\n"); qrcode.generate(qr, { small: true }); }
    if (connection === "open") console.log(`\n✅ ${config.botName} conectado! Digite ${config.prefix}menu no grupo para ver os comandos.\n`);
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = code !== DisconnectReason.loggedOut;
      console.log("Conexão fechada. Reconectar?", shouldReconnect, "Código:", code);
      if (shouldReconnect) start();
      else console.log("Sessão encerrada. Apague a pasta auth/ e rode npm start de novo para escanear outro QR.");
    }
  });
  sock.ev.on("messages.upsert", async ({ messages }) => {
    for (const m of messages) handleMessage(sock, m).catch(console.error);
  });
}
start();
