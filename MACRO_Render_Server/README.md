# MACRO Render Server v2

Manager PC와 웹/Windows/Android MACRO 클라이언트 사이의 HTTPS/WSS 릴레이입니다.

Render 환경변수 `HOST_SECRET`을 설정하고 Manager PC의 `MACRO_HOST_SECRET`과 동일하게 맞추세요.

- `/health`: Host 연결 상태
- `/host`: Manager PC WebSocket
- `/api/*`: Manager PC 로컬 API로 프록시
- `/`: MACRO UI

Kakao 인증 파일과 로컬 메시지 아카이브는 Render에 저장하지 않습니다.

## Public voice room status

The public page is /voice-status. The Render host socket supplies hosting availability. Run
`node voice-status-publisher.cjs` on the Windows MACRO host with its existing MACRO_TOKEN and
MACRO_HOST_SECRET environment. Run it separately from the bot process. It publishes aggregate
service health only, without account names, IDs, chat details or credentials in the payload.

The bot account suspension label is for confirmed suspensions. Set the relevant account key to
"suspended" in the host's system/voice-status-overrides.json after confirmation. For example,
`{"account-key":"suspended"}`. Remove that entry after account recovery. Authentication failures
are shown separately because an expired or rejected session does not establish a suspension.

The Render instance keeps the latest 100 transitions in data/voice-status.json. For retention
across Render instance replacements, attach a persistent Render disk and set
VOICE_STATUS_HISTORY_FILE to an absolute path on that disk.

Transient bot reconnects are excluded from public history. Confirmed unexpected voice room
terminations and subsequent successful openings are recorded from the host voice archive.
