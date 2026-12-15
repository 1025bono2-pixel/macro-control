'use strict';

const labels = {
  operational: ['정상', 'good'], hosting_error: ['호스팅 오류', 'bad'],
  suspended: ['봇 계정 정지', 'bad'], auth_required: ['봇 계정 인증 필요', 'warn'],
  interrupted: ['봇 연결 일시 중단', 'warn'], unknown: ['확인 불가', 'neutral']
};
const time = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit'
});
const percent = new Intl.NumberFormat('ko-KR', {maximumFractionDigits: 2});
const byId = id => document.getElementById(id);
const button = byId('refresh');

function formatConnected(ms) {
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  if (hours) return hours + '시간 ' + minutes + '분';
  if (minutes) return minutes + '분 ' + seconds % 60 + '초';
  return seconds + '초';
}

function showMetric(id, status, stability) {
  const [label, tone] = labels[status] || labels.unknown;
  byId(id).textContent = label;
  byId(id).dataset.tone = tone;
  const value = stability?.percent;
  const hasRate = Number.isFinite(value) && value >= 0 && value <= 100;
  const rate = byId(id + '-rate');
  rate.textContent = hasRate ? percent.format(value) : '—';
  rate.nextElementSibling.hidden = !hasRate;
  byId(id + '-gauge').style.setProperty('--rate', hasRate ? value + '%' : '0%');
  byId(id + '-samples').textContent = Number.isFinite(stability?.connectedMs)
    ? formatConnected(stability.connectedMs) + '째 연결 중'
    : hasRate ? '연결 중단 상태' : '연결 상태 확인 불가';
}

function paint(snapshot) {
  const overall = snapshot.host === 'operational' ? snapshot.bot : snapshot.host;
  const [message, tone] = labels[overall] || labels.unknown;
  byId('overview').dataset.tone = tone;
  byId('summary').textContent = overall === 'operational' ? '모든 서비스 정상' : message;
  if (snapshot.lastCheckedAt) {
    byId('checked').textContent = '마지막 확인 ' + time.format(snapshot.lastCheckedAt) + ' · 한국시간';
  } else {
    byId('checked').textContent = '최근 봇 확인 기록 없음';
  }
  for (const id of ['host', 'bot']) showMetric(id, snapshot[id], snapshot.stability?.[id]);
}

let pending;
async function refresh(manual = false) {
  if (pending && !manual) return;
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  if (manual) button.setAttribute('aria-busy', 'true');
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch('/api/public/voice-status', {
      cache: 'no-store', signal: controller.signal
    });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (pending === controller) paint(data);
  } catch {
    if (pending !== controller) return;
    paint({host:'unknown',bot:'unknown'});
    byId('summary').textContent = '상태 서버에 연결할 수 없습니다';
    byId('checked').textContent = '잠시 후 연결 상태를 다시 확인합니다.';
  } finally {
    clearTimeout(timeout);
    if (pending === controller) {
      pending = undefined;
      button.removeAttribute('aria-busy');
    }
  }
}
button.addEventListener('click', () => void refresh(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
void refresh();
setInterval(() => { if (!document.hidden) void refresh(); }, 2000);
