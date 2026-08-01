# 다음 세션에서 이어서 할 일

## 지금까지 정한 것

- **목표**: 매번 HTML을 내려받지 않고, 서기부 여러 명이 같은 주소에서 보고 고치면 자동 저장되는 형태
- **방식**: Vercel 배포 + Upstash Redis (무료 티어, 잠자지 않음)
- **편집 인원**: 서기부 2~5명
- **권한**: 공통 비밀번호 1개. 링크는 누구나 열어볼 수 있고, 수정하려면 비밀번호 입력

## 끝난 것 (`vercel-app/`)

| 파일 | 내용 | 상태 |
| --- | --- | --- |
| `lib/seed.json` | 87개 항목 기본 데이터 | 완료 |
| `lib/store.js` | Upstash Redis 어댑터. 환경변수 이름 3종(`UPSTASH_…`/`KV_…`/`REDIS_…`) 모두 인식, 접속 정보 없으면 로컬 파일 저장소로 대체 | 완료 · 로컬 검증됨 |
| `lib/auth.js` | 공통 비밀번호 인증. 비밀번호 대신 HMAC 값만 쿠키에 저장, 무차별 대입 제한 포함 | 완료 · 로컬 검증됨 |
| `api/items.js` | 조회는 공개 / 추가·수정·삭제·메타저장·초기화는 권한 필요 | 완료 · 로컬 검증됨 |
| `api/auth.js` | 로그인·로그아웃·세션 확인 | 완료 · 로컬 검증됨 |
| `vercel.json`, `package.json`, `.env.example` | 배포 설정 | 완료 |
| `public/index.html` | 서버 연동 화면(읽기전용·로그인 모달·10초 폴링) | 완료 · 로컬 검증됨 |
| `dev-server.js` | 무의존성 로컬 서버(핸들러 그대로 구동) | 완료 |
| `test-app.js` | Playwright E2E(로드·로그인·CRUD·동시편집·영속성) | 완료 · 통과 |

> `gitignore.txt` 는 원래 `.gitignore` 입니다. 상위 폴더 것과 겹치지 않게 이름만 바꿔뒀으니,
> 이 폴더를 따로 저장소로 뗄 때 다시 `.gitignore` 로 되돌리면 됩니다.

## 남은 것 — 이제 대시보드 작업만

코드·로컬 검증·GitHub push 는 모두 끝났습니다. 남은 건 상윤님이 Vercel 대시보드에서 하는 세 단계뿐:

1. **Vercel Import** — `mandel-17/materials-for-camp` 가져오기, **Root Directory = `vercel-app`**
2. **Upstash Redis 연결** (Storage 탭, 무료)
3. **`EDIT_PASSWORD` 환경변수** 설정 후 배포

→ 자세한 절차는 [DEPLOY.md](DEPLOY.md). 배포되면 README 의 "배포 주소" 칸에 URL 을 적어두세요.

### 이번 세션에 끝낸 것
- `public/index.html` 서버 연동형으로 개편(읽기전용·로그인 모달·10초 폴링·마지막 저장 우선)
- `dev-server.js`, `test-app.js` 추가 → `npm test` 5개 시나리오 모두 통과
- `.gitignore`에 `.local-store.json` 추가, README·DEPLOY.md 정리, `main` 에 push

## 참고: 클라우드 세션에서 git 쓸 때

이 폴더를 클라우드 세션에서 다루면 파일 삭제가 막혀 있어서, git이 커밋할 때마다 만드는
`.git/HEAD.lock` 이 지워지지 않고 남아 다음 커밋을 막습니다. 커밋 후 매번 잠금 파일을
치워줘야 하니, git 작업이 많은 세션은 데스크톱 앱에서 **"Run this task" → 내 컴퓨터에서 실행**
으로 시작하는 편이 낫습니다. 상윤님 PC에서 직접 git을 쓸 때는 아무 문제 없습니다.

## 참고: `_to_delete/` 폴더

제가 클라우드에서 삭제를 못 해서 모아둔 임시 파일들입니다. 통째로 지우셔도 됩니다.
