'use strict';

const botStates = new Set(['operational', 'interrupted', 'auth_required', 'suspended', 'unknown']);
const recentWindow = 5 * 60 * 1000;
const staleAfter = 45000;
const shortOutage = 30000;
const initial = () => ({state: 'unknown', connectedSince: null, creditSince: null, paused: null});

function createMonitor(now = Date.now) {
  const host = initial();
  const bot = initial();
  let lastCheckedAt = null;

  function update(component, next, at, transient = false) {
    if (component.state === next) return;
    if (next === 'operational') {
      const pause = component.paused;
      component.connectedSince = at;
      component.creditSince = pause && at - pause.at <= shortOutage ? pause.since + at - pause.at : at;
      component.paused = null;
    } else {
      if (!transient) component.paused = null;
      else if (component.state === 'operational') component.paused = {at, since: component.creditSince};
      component.connectedSince = null;
      component.creditSince = null;
    }
    component.state = next;
  }

  function expireBot(at) {
    if (lastCheckedAt !== null && at - lastCheckedAt >= staleAfter) update(bot, 'unknown', at);
  }

  function assess(component, at) {
    const {state, connectedSince} = component;
    if (state === 'unknown') return {percent: null, connectedMs: null};
    if (state !== 'operational') return {percent: 0, connectedMs: null};
    const connectedMs = Math.max(0, at - connectedSince);
    return {percent: Math.min(100, Math.floor(Math.max(0, at - component.creditSince) / recentWindow * 100)), connectedMs};
  }

  return {
    observeHost(connected) {
      const at = now();
      update(host, connected ? 'operational' : 'hosting_error', at, !connected);
      if (!connected) update(bot, 'unknown', at, true);
    },
    ingest(input) {
      if (!botStates.has(input?.bot)) return false;
      const at = now();
      expireBot(at);
      if (host.state !== 'operational') return true;
      lastCheckedAt = at;
      update(bot, input.bot, at, input.bot === 'interrupted');
      const disconnect = input.lastBotDisconnectAt;
      const reconnect = input.lastBotReconnectAt;
      if (bot.state === 'operational' && Number.isSafeInteger(disconnect) && Number.isSafeInteger(reconnect) &&
          disconnect < reconnect && reconnect <= at && disconnect >= bot.connectedSince) {
        bot.connectedSince = reconnect;
        bot.creditSince = reconnect - disconnect <= shortOutage
          ? bot.creditSince + reconnect - disconnect : reconnect;
      }
      return true;
    },
    snapshot() {
      const at = now();
      expireBot(at);
      return {host: host.state, bot: bot.state, lastCheckedAt, observedAt: at,
        stability: {host: assess(host, at), bot: assess(bot, at)}};
    }
  };
}

module.exports = {createMonitor};
