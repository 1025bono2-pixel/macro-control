'use strict';
const fs = require('node:fs');
const path = require('node:path');

const statuses = new Set(['operational', 'interrupted', 'auth_required', 'suspended', 'unknown']);
const sampleInterval = 30000;
const windowMs = 24 * 60 * 60 * 1000;

function createMonitor(file, now = Date.now) {
  let samples = [];
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(saved.samples)) samples = saved.samples;
  } catch (error) { if (error.code !== 'ENOENT') console.error('[STATUS] Unable to read availability data'); }
  let host = 'unknown';
  let bot = 'unknown';
  let lastSeenAt = null;

  function current(at) {
    const fresh = lastSeenAt !== null && at - lastSeenAt < 45000;
    return {host, bot: host === 'operational' && fresh ? bot : 'unknown', lastCheckedAt: lastSeenAt};
  }

  function summarize(key, cutoff) {
    let checks = 0;
    let healthy = 0;
    for (const row of samples) {
      if (row.at < cutoff || typeof row[key] !== 'boolean') continue;
      checks++;
      if (row[key]) healthy++;
    }
    return {checks, percent: checks ? Math.round(healthy / checks * 10000) / 100 : null};
  }

  function sample() {
    const at = now();
    if (Math.floor(samples.at(-1)?.at / sampleInterval) === Math.floor(at / sampleInterval)) return;
    const state = current(at);
    if (state.host === 'unknown' && state.bot === 'unknown') return;
    const row = {at};
    if (state.host !== 'unknown') row.host = state.host === 'operational';
    if (state.bot !== 'unknown') row.bot = state.bot === 'operational';
    samples = [...samples.filter(item => item.at >= at - windowMs), row];
    try {
      fs.mkdirSync(path.dirname(file), {recursive: true});
      fs.writeFileSync(file + '.tmp', JSON.stringify({samples}), {mode: 0o600});
      fs.renameSync(file + '.tmp', file);
    } catch { console.error('[STATUS] Unable to save availability data'); }
  }

  return {
    sample,
    observeHost(connected) {
      host = connected ? 'operational' : 'hosting_error';
    },
    ingest(input) {
      if (!statuses.has(input?.bot)) return false;
      bot = input.bot;
      lastSeenAt = now();
      if (!samples.length) sample();
      return true;
    },
    snapshot() {
      const at = now();
      return {...current(at), availability: {
        host: summarize('host', at - windowMs),
        bot: summarize('bot', at - windowMs)
      }};
    }
  };
}
module.exports = {createMonitor, sampleInterval};
