'use strict';
const fs = require('node:fs');
const path = require('node:path');

const statuses = ['operational', 'interrupted', 'auth_required', 'suspended', 'unknown'];
const accountIssues = new Set(['auth_required', 'suspended']);
const roomStatuses = new Set(['room_ended', 'operational']);
const maxHistory = 100;

function createMonitor(file, now = Date.now) {
  let data = { lastSeenAt: null, host: 'unknown', bot: 'unknown', botIncident: null, history: [] };
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    data = {...data, ...saved};
    if (saved.version !== 2) {
      data.history = data.history.filter(entry => entry.component !== 'bot' || accountIssues.has(entry.status));
    }
  } catch (error) { if (error.code !== 'ENOENT') console.error('[STATUS] Unable to read history'); }
  let observed = false;

  function save() {
    try {
      fs.mkdirSync(path.dirname(file), {recursive: true});
      fs.writeFileSync(file + '.tmp', JSON.stringify({...data, version: 2}), {mode: 0o600});
      fs.renameSync(file + '.tmp', file);
    } catch { console.error('[STATUS] Unable to save history'); }
  }

  function record(component, status, at) {
    if (data.history.some(entry => entry.component === component && entry.status === status && entry.at === at)) return;
    data.history = [...data.history, {component, status, at}]
      .sort((a, b) => b.at - a.at).slice(0, maxHistory);
  }

  return {
    observeHost(connected) {
      observed = true;
      const status = connected ? 'operational' : 'hosting_error';
      if (data.host === status) return;
      if (data.host !== 'unknown' || !connected) record('host', status, now());
      data.host = status;
      save();
    },
    ingest(input) {
      if (!input || !statuses.includes(input.bot)) return false;
      if (input.version !== 2 && data.publisherVersion === 2) return true;
      const at = now();
      data.publisherVersion = input.version === 2 ? 2 : 1;
      data.lastSeenAt = at;
      if (input.version === 2 && Array.isArray(input.roomEvents)) {
        for (const event of input.roomEvents.slice(0, 20)) {
          if (roomStatuses.has(event?.status) && Number.isSafeInteger(event.at) &&
              event.at >= at - 86400000 && event.at <= at + 5000) record('room', event.status, event.at);
        }
      }
      if (accountIssues.has(input.bot) && data.botIncident !== input.bot) {
        record('bot', input.bot, at);
        data.botIncident = input.bot;
      }
      if (input.bot === 'operational' && data.botIncident) {
        record('bot', 'operational', at);
        data.botIncident = null;
      }
      data.bot = input.bot;
      save();
      return true;
    },
    snapshot() {
      const fresh = Boolean(data.lastSeenAt && now() - data.lastSeenAt < 45000);
      return {host: observed ? data.host : 'unknown',
        bot: observed && data.host === 'operational' && fresh ? data.bot : 'unknown',
        lastCheckedAt: data.lastSeenAt, history: data.history};
    }
  };
}
module.exports = {createMonitor};
