// Configurações do bot — edite aqui
module.exports = {
  botName: "Nexus Erx",
  prefix: "!",
  // Baixar vídeo automaticamente quando alguém mandar link no grupo?
  // true = baixa sozinho, false = só baixa com !baixar <link>
  autoBaixar: true,
  // Tamanho máximo do vídeo baixado, em MB (WhatsApp trava acima de ~100MB)
  maxVideoMB: 90,
  // Duração máxima do vídeo para figurinha, em segundos
  maxStickerVideoSeg: 10,
  // Duração máxima do áudio extraído com !saudio, em segundos (5 min)
  maxAudioSeg: 300,
  // --- Anti-link ---
  // true = apaga link de quem não é admin e avisa. Admin pode mandar link.
  // Links de vídeo (TikTok, Instagram, YouTube, Facebook, Kwai) são permitidos,
  // porque o bot baixa eles. O resto é bloqueado.
  antiLink: true,
  // --- Anti-flood ---
  // true = apaga mensagens de quem manda muitas mensagens seguidas
  antiFlood: true,
  // Quantas mensagens em quantos segundos contam como flood
  floodMaxMessages: 5,
  floodWindowSeg: 10,
  // Quantos avisos antes de remover a pessoa do grupo (só funciona se o bot for admin)
  // 0 = nunca remove, só apaga e avisa
  maxWarnings: 3
};
