'use strict';
const labels = {
  operational: ['정상', 'good'], hosting_error: ['호스팅 오류', 'bad'],
  suspended: ['봇 계정 정지', 'bad'], auth_required: ['봇 계정 인증 필요', 'warn'],
  room_ended: ['예기치 않은 보이스룸 종료', 'bad'],
  interrupted: ['봇 연결 일시 중단', 'warn'], unknown: ['확인 불가', 'neutral']
};
const components = {host: '호스팅', bot: '보이스룸 봇', room: '보이스룸'};
const date = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'medium'
});
const byId = id => document.getElementById(id);
function paint(snapshot) {
  const host = snapshot.host;
  const bot = snapshot.bot;
  const overall = host === 'operational' ? bot : host;
  const [message,tone] = labels[overall] || labels.unknown;
  byId('overview').dataset.tone = tone;
  byId('summary').textContent = overall === 'operational' ? '모든 서비스 정상' : message;
  byId('checked').textContent = snapshot.lastCheckedAt
    ? '마지막 확인 ' + date.format(snapshot.lastCheckedAt) : '최근 확인 기록 없음';
  for (const [id,status] of Object.entries({host,bot})) {
    const [label,color] = labels[status] || labels.unknown;
    byId(id).textContent = label;
    byId(id).dataset.tone = color;
  }
  if (!snapshot.history) return;
  const items = snapshot.history.map(entry => {
    const li = document.createElement('li');
    const detail = document.createElement('span');
    const clock = document.createElement('time');
    detail.textContent = entry.status === 'room_ended' ? labels.room_ended[0]
      : components[entry.component] + ' · ' + (entry.status === 'operational' ? '복구' : labels[entry.status]?.[0]);
    clock.dateTime = new Date(entry.at).toISOString();
    clock.textContent = date.format(entry.at);
    li.append(detail,clock);
    return li;
  });
  byId('events').replaceChildren(...items);
  byId('empty').textContent = items.length ? '' : '기록된 장애가 없습니다.';
  byId('empty').hidden = Boolean(items.length);
}
async function refresh() {
  const button = byId('refresh');
  button.disabled = true;
  try {
    const response = await fetch('/api/public/voice-status', {cache: 'no-store', signal: AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error();
    paint(await response.json());
  } catch {
    paint({host:'unknown',bot:'unknown'});
    byId('summary').textContent = '상태 서버에 연결할 수 없습니다';
    if (!byId('events').childElementCount) byId('empty').textContent = '이력을 불러올 수 없습니다.';
  } finally { button.disabled = false; }
}
byId('refresh').addEventListener('click', refresh);
void refresh();
setInterval(() => { if (!byId('refresh').disabled) void refresh(); }, 15000);
