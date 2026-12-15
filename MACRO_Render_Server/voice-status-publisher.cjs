'use strict';
const fs = require('node:fs');
const path = require('node:path');

const secret = process.env.MACRO_HOST_SECRET;
const token = process.env.MACRO_TOKEN;
const remote = (process.env.MACRO_REMOTE_URL || 'https://macro-control.onrender.com').replace(/\/$/, '');
const port = process.env.MACRO_PORT || 8787;
const dir = process.env.MACRO_DATA_DIR || path.join(process.env.APPDATA, 'MACRO');
const system = path.join(dir, 'system');

function read(file, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(system, file), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

async function publish() {
  let snapshot = {bot: 'unknown'};
  try {
    const config = read('voice-bot.json', {});
    const overrides = read('voice-status-overrides.json', {});
    const response = await fetch('http://127.0.0.1:' + port + '/api/status', {
      headers: {authorization: 'Bearer ' + token}, signal: AbortSignal.timeout(3500)
    });
    if (!response.ok) throw new Error('local status unavailable');
    const {accounts} = await response.json();
    const bots = accounts.filter(({key}) => {
      const saved = config[key];
      return (Array.isArray(saved) ? saved : saved?.rooms)?.length;
    });
    const recent = bots.map(bot => ({
      disconnected: Date.parse(bot.lastDisconnectedAt),
      reconnected: Date.parse(bot.lastReadyAt)
    })).filter(event => event.reconnected > event.disconnected)
      .sort((a,b) => b.disconnected - a.disconnected)[0];
    snapshot = {
      lastBotDisconnectAt: recent?.disconnected,
      lastBotReconnectAt: recent?.reconnected,
      bot: bots.some(bot => Object.hasOwn(overrides, bot.key) && overrides[bot.key] === 'suspended') ? 'suspended'
        : bots.some(bot => bot.authRequired) ? 'auth_required'
        : bots.some(bot => !bot.online) ? 'interrupted'
        : bots.length ? 'operational' : 'unknown'
    };
  } catch { /* Report the observation failure without exposing account data. */ }
  const result = await fetch(remote + '/internal/voice-status', {
    method: 'POST', headers: {authorization: 'Bearer ' + secret, 'content-type': 'application/json'},
    body: JSON.stringify(snapshot), signal: AbortSignal.timeout(5500)
  });
  if (result.status !== 204) throw new Error('status upload rejected (' + result.status + ')');
}

async function main() {
  if (!secret || !token) throw new Error('MACRO_HOST_SECRET and MACRO_TOKEN are required');
  let failed = false;
  do {
    try {
      await publish();
      if (failed || process.argv.includes('--once')) console.log('[VOICE STATUS] Published');
      failed = false;
    } catch (error) {
      if (!failed) console.error('[VOICE STATUS] ' + error.message);
      failed = true;
      if (process.argv.includes('--once')) process.exitCode = 1;
    }
    if (!process.argv.includes('--once')) await new Promise(resolve => setTimeout(resolve, 5000));
  } while (!process.argv.includes('--once'));
}
main().catch(error => {console.error(error.message); process.exitCode = 1;});
