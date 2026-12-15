'use strict';
const fs = require('node:fs');

function tail(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - 256 * 1024);
    const bytes = Buffer.alloc(size - start);
    const count = fs.readSync(fd, bytes, 0, bytes.length, start);
    const content = bytes.subarray(0, count).toString('utf8');
    return (start ? content.slice(content.indexOf('\n') + 1) : content).split('\n');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  } finally { if (fd !== undefined) fs.closeSync(fd); }
}

function roomEvents(files, now = Date.now()) {
  const events = [];
  for (const file of files) {
    const down = new Set();
    for (const line of tail(file)) {
      if (!line) continue;
      let row;
      try { row = JSON.parse(line); } catch { continue; }
      if (row.event !== 'voice_room_command' || !row.roomId) continue;
      const at = Date.parse(row.at);
      const inWindow = at >= now - 86400000 && at <= now;
      if (row.status === 'ended_by_server' && Number.isFinite(row.reason) && row.reason !== 0) {
        if (!down.has(row.roomId) && inWindow) events.push({at, status: 'room_ended'});
        down.add(row.roomId);
      }
      if (row.status === 'create_acknowledged' && down.delete(row.roomId) && inWindow) {
        events.push({at, status: 'operational'});
      }
    }
  }
  return events.sort((a, b) => b.at - a.at).slice(0, 20);
}
module.exports = {roomEvents};
