'use strict';
const fs = require('node:fs');
const path = require('node:path');

const statuses = ['operational', 'interrupted', 'auth_required', 'suspended', 'unknown'];
const maxHistory = 100;
function createMonitor(file, now = Date.now) {
  let data = { lastSeenAt: null, host: 'unknown', bot: 'unknown', history: [] };
  try { data = { ...data, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; }
  catch (error) { if (error.code !== 'ENOENT') console.error('[STATUS] Unable to read history'); }
  let observed = false;
  function save() {
    try {
      fs.mkdirSync(path.dirname(file), {recursive: true});
      fs.writeFileSync(file + '.tmp', JSON.stringify(data), {mode: 0o600});
      fs.renameSync(file + '.tmp', file);
    } catch { console.error('[STATUS] Unable to save history'); }
  }
  function record(component, status, at) {
    if (data.history.some(entry => entry.component === component && entry.status === status && entry.at === at)) return;
    data.history = [...data.history, {component, status, at}]
      .sort((a, b) => b.at - a.at).slice(0, maxHistory);
  }
  function change(component, status, at) {
    if (data[component] === status) return;
    if (status !== 'unknown' && (data[component] !== 'unknown' || status !== 'operational')) record(component, status, at);
    data[component] = status;
    save();
  }
  return {
    observeHost(connected) {
      observed = true;
      change('host', connected ? 'operational' : 'hosting_error', now());
    },
    ingest(input) {
      if (!input || !statuses.includes(input.bot)) return false;
      const at = now();
      const previous = data.lastSeenAt;
      data.lastSeenAt = at;
      if (Array.isArray(input.interruptions) && input.bot === 'operational') {
        for (const pair of input.interruptions.slice(0, 20)) {
          if (!Array.isArray(pair)) continue;
          const [start, end] = pair;
          if (Number.isSafeInteger(start) && start > (previous || at - 60000) && start <= at &&
              Number.isSafeInteger(end) && end > start && end <= at) {
            record('bot', 'interrupted', start);
            record('bot', 'operational', end);
          }
        }
      }
      change('bot', input.bot, at);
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
