require('dotenv').config();
const path = require('path');
const fs = require('fs');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');
const { Client, GatewayIntentBits, Events } = require('discord.js');
const { joinVoiceChannel, VoiceConnectionStatus, entersState } = require('@discordjs/voice');

const { DISCORD_TOKEN, GUILD_ID, VOICE_CHANNEL_ID, TEXT_CHANNEL_ID } = process.env;
const PORT = Number(process.env.PORT) || 3000;

// ── 캐릭터 이미지 매핑 ─────────────────────────────
function loadCharacters() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'characters.json'), 'utf8'));
  } catch {
    return {};
  }
}

// ── 상태: 통화방에 있는 사람들 ─────────────────────
/** @type {Map<string, {id:string,name:string,image:string,speaking:boolean,muted:boolean}>} */
const members = new Map();

// 등록 안 된 사람은 null → 화면에 안 나옴
function makeMember(member, voiceState) {
  const custom = loadCharacters()[member.id];
  if (!custom || typeof custom !== 'object') return null;
  return {
    id: member.id,
    name: custom.name || member.displayName,
    image: `/${custom.image}`,
    seat: Number(custom.seat) || 0,
    facing: custom.facing || 'front',
    speaking: false,
    muted: Boolean(voiceState?.mute || voiceState?.deaf),
  };
}

// ── 웹서버 + WebSocket ────────────────────────────
const app = express();
// 파일을 전부 한 폴더에 둬도 되게: 페이지 + 그림 파일만 공개
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, 'index.html')));
app.get(/^\/[\w-]+\.(png|jpe?g|gif|webp)$/i, (req, res) => res.sendFile(path.join(__dirname, req.path)));
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const ws of wss.clients) if (ws.readyState === 1) ws.send(data);
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'init', members: [...members.values()] }));
});

// ── 디스코드 봇 ───────────────────────────────────
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // 개발자 포털에서 켜야 함
  ],
});

function addMember(member, voiceState) {
  if (member.user.bot) return;
  const m = makeMember(member, voiceState);
  if (!m) return;
  members.set(m.id, m);
  broadcast({ type: 'join', member: m });
}

function removeMember(id) {
  if (!members.delete(id)) return;
  broadcast({ type: 'leave', id });
}

function setSpeaking(id, speaking) {
  const m = members.get(id);
  if (!m || m.speaking === speaking) return;
  m.speaking = speaking;
  broadcast({ type: 'speaking', id, speaking });
}

// ── 슬래시 명령어 ─────────────────────────────────
// /초대    : 명령어 친 사람이 있는 통화방으로 봇이 들어옴
// /채팅방  : 명령어 친 채팅방의 채팅을 말풍선으로 띄움
// /나가기  : 봇이 통화방에서 나감
let currentChannelId = null; // 봇이 들어간 통화방
let chatChannelId = TEXT_CHANNEL_ID || null; // 말풍선으로 띄울 채팅방
let connection = null;

const COMMANDS = [
  { name: '초대', description: '내가 있는 통화방으로 봇 부르기' },
  { name: '채팅방', description: '이 채팅방의 채팅을 말풍선으로 띄우기' },
  { name: '나가기', description: '봇을 통화방에서 내보내기' },
];

function leaveVoice() {
  if (connection) { connection.destroy(); connection = null; }
  currentChannelId = null;
  members.clear();
  broadcast({ type: 'init', members: [] });
}

function joinChannel(channel) {
  if (connection) connection.destroy();
  currentChannelId = channel.id;

  members.clear();
  for (const [, member] of channel.members) {
    if (member.user.bot) continue;
    const m = makeMember(member, member.voice);
    if (m) members.set(m.id, m);
  }
  broadcast({ type: 'init', members: [...members.values()] });

  const conn = joinVoiceChannel({
    channelId: channel.id,
    guildId: channel.guild.id,
    adapterCreator: channel.guild.voiceAdapterCreator,
    selfDeaf: false, // 말하는 걸 감지하려면 귀를 열어둬야 함
    selfMute: true,
  });
  connection = conn;
  console.log(`🎧 ${channel.name} 입장`);

  conn.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(conn, VoiceConnectionStatus.Signalling, 5_000),
        entersState(conn, VoiceConnectionStatus.Connecting, 5_000),
      ]);
    } catch {
      if (connection !== conn) return; // 이미 다른 방으로 옮김
      // 누가 봇을 강제로 내보냈거나 연결이 끊김 → 같은 방으로 재접속 시도
      const ch = channel.guild.channels.cache.get(channel.id);
      if (ch) setTimeout(() => connection === conn && joinChannel(ch), 3_000);
    }
  });

  conn.receiver.speaking.on('start', (id) => setSpeaking(id, true));
  conn.receiver.speaking.on('end', (id) => setSpeaking(id, false));
}

client.once(Events.ClientReady, async () => {
  console.log(`🤖 ${client.user.tag} 로그인`);
  const guild = await client.guilds.fetch(GUILD_ID);
  await guild.commands.set(COMMANDS); // 서버 전용 명령어 → 바로 적용됨
  console.log('⌨️  /초대 /채팅방 /나가기 등록 완료');

  // (선택) .env에 VOICE_CHANNEL_ID가 있으면 켜질 때 바로 그 방에 들어감
  if (VOICE_CHANNEL_ID) {
    const ch = await guild.channels.fetch(VOICE_CHANNEL_ID).catch(() => null);
    if (ch?.isVoiceBased()) joinChannel(ch);
  }
});

client.on(Events.InteractionCreate, async (it) => {
  if (!it.isChatInputCommand()) return;

  if (it.commandName === '초대') {
    const vc = it.member?.voice?.channel;
    if (!vc) return it.reply({ content: '먼저 통화방에 들어가 있어야 해!', ephemeral: true });
    joinChannel(vc);
    return it.reply({ content: `🔥 **${vc.name}** 모닥불에 합류!`, ephemeral: true });
  }

  if (it.commandName === '채팅방') {
    chatChannelId = it.channelId;
    return it.reply({ content: '💬 이제 이 채팅방 채팅이 말풍선으로 떠!', ephemeral: true });
  }

  if (it.commandName === '나가기') {
    if (!currentChannelId) return it.reply({ content: '지금 통화방에 없어', ephemeral: true });
    leaveVoice();
    return it.reply({ content: '👋 나갔어', ephemeral: true });
  }
});

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  if (!currentChannelId) return;
  if (newState.id === client.user.id) return; // 봇 자신

  const id = newState.id;
  const wasIn = oldState.channelId === currentChannelId;
  const isIn = newState.channelId === currentChannelId;

  if (!wasIn && isIn) addMember(newState.member, newState);
  else if (wasIn && !isIn) removeMember(id);
  else if (isIn) {
    const m = members.get(id);
    const muted = Boolean(newState.mute || newState.deaf);
    if (m && m.muted !== muted) {
      m.muted = muted;
      if (muted) m.speaking = false;
      broadcast({ type: 'mute', id, muted });
    }
  }
});

client.on(Events.MessageCreate, (msg) => {
  if (msg.author.bot) return;
  // /채팅방으로 정한 곳이 있으면 거기, 없으면 통화방 자체 채팅
  const watched = chatChannelId ? msg.channelId === chatChannelId : msg.channelId === currentChannelId;
  if (!watched) return;
  if (!members.has(msg.author.id)) return; // 통화방에 있는 사람만

  const text = (msg.cleanContent || (msg.attachments.size ? '📎 첨부파일' : '')).slice(0, 120);
  if (!text) return;
  broadcast({ type: 'chat', id: msg.author.id, text });
});

app.get('/health', (_req, res) => res.send('ok'));

server.listen(PORT, () => console.log(`🌐 http://localhost:${PORT}`));

// Render 무료 플랜은 15분 동안 요청이 없으면 잠듦 → 10분마다 자기 자신을 깨움
const SELF_URL = process.env.RENDER_EXTERNAL_URL || process.env.SELF_URL;
if (SELF_URL) {
  setInterval(() => {
    fetch(`${SELF_URL}/health`).catch(() => {});
  }, 10 * 60 * 1000);
  console.log(`⏰ keep-alive: ${SELF_URL}/health`);
}
client.login(DISCORD_TOKEN).catch((e) => console.error("❌ 봇 로그인 실패 (토큰 확인):", e.message));
