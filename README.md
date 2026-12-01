# Discord Voice Stage

모닥불 둘레 9자리. 통화방에 들어오면 캐릭터 등장 → 말하면 밝아지고 통통 튐 → 채팅 치면 머리 위 말풍선.

## 1. 봇 만들기
1. https://discord.com/developers/applications → New Application → **Bot** 탭
2. **Reset Token** → 토큰 복사
3. 같은 페이지에서 **MESSAGE CONTENT INTENT** 켜기 (말풍선용, 필수)
4. **OAuth2 → URL Generator**: `bot`, `applications.commands` 체크 → 권한 `View Channels`, `Connect`, `Read Message History` → 생성된 링크로 서버에 초대

## 2. 설정
```
npm install
cp .env.example .env      # 윈도우: copy .env.example .env
```
`.env`에 토큰, 서버 ID 입력
(디스코드 설정 → 고급 → 개발자 모드 켜고 서버/채널 우클릭 → ID 복사)

## 3. 캐릭터 등록 (등록된 사람만 화면에 나옴)
- `public/characters/`에 char1~9.png 들어있음 (보내준 9개, 투명 배경으로 잘라둠)
- `characters.json`에서 `유저ID_1` 같은 키를 실제 디스코드 유저 ID로 바꾸기
- `characters.json`에 `"유저ID": { "image": "파일.png", "seat": 1 }` 추가
- seat 1~9: 모닥불 둘레 자리. 1번 맨 왼쪽 → 5번 불 건너편 가운데 → 9번 맨 오른쪽 (화면 쪽은 비워둠)
- facing: 그림이 원래 보는 방향 `front`/`left`/`right`. 불 쪽을 보도록 자동 좌우반전 + 불 쪽으로 살짝 기울어짐
- 자리가 겹치거나 비어있으면 빈 자리에 자동 배치
- `"name"`을 넣으면 디스코드 닉네임 대신 그 이름 표시

## 4. 실행
```
npm start
```
- 브라우저: http://localhost:3000
- 디스코드 없이 미리보기: http://localhost:3000/?demo
- OBS 브라우저 소스: http://localhost:3000/?transparent (배경 투명)

## 참고
- 디스코드 명령어:
  - `/초대` → 내가 있는 통화방으로 봇이 들어옴
  - `/채팅방` → 명령어 친 채팅방의 채팅이 말풍선으로 뜸 (안 정하면 통화방 자체 채팅)
  - `/나가기` → 봇 퇴장
- 봇은 화면에 안 나옴
- 말풍선은 통화방에 있는 등록된 사람 채팅만 뜸
- 크기/밝기/말풍선 시간은 `public/index.html` 맨 위 `:root` 값 수정
- Node.js 18 이상 필요

## 5. 웹사이트로 올리기 (Render 무료)
1. GitHub에 새 저장소 만들고 이 폴더 통째로 올리기 (`.env`는 자동으로 빠짐 — 토큰 절대 올리면 안 됨)
   - 올리기 전에 `characters.json`의 유저ID를 실제 ID로 바꿔두기
2. https://render.com 가입 (GitHub 계정으로) → **New → Blueprint** → 그 저장소 선택
3. 환경변수 입력칸에 `DISCORD_TOKEN`, `GUILD_ID` 넣기 → Deploy
4. 몇 분 뒤 `https://discord-campfire-xxxx.onrender.com` 같은 주소가 생김 → 그게 웹사이트
   - OBS용: 주소 뒤에 `?transparent`

참고
- 무료 플랜은 15분 동안 접속이 없으면 잠드는데, 10분마다 스스로 깨우게 해둠
- 무료는 한 달 750시간 = 서비스 1개 24시간 돌리기 딱 됨
- 코드/그림 바꾸면 GitHub에 올리기만 하면 자동 재배포
- 만약 Render에서 "말하면 밝아지기"가 안 되면 (음성 연결 문제) 그건 내 PC에서 `npm start`로 돌리는 게 확실함
