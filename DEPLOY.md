# 배포 안내서 — Vercel + Upstash Redis

한 주소에서 서기부 여러 명이 함께 보고 고치는 웹 페이지를 띄우는 절차입니다.
코드는 이미 `github.com/mandel-17/materials-for-camp` 에 올라가 있으니, 아래 대시보드 작업만 하면 됩니다.
(한 번만 세팅하면 다음부터는 GitHub 에 push 할 때마다 자동 재배포됩니다.)

준비물: GitHub 계정(mandel-17), Vercel 계정(무료), 정하실 **공통 비밀번호** 하나.

---

## 1. Vercel 로 프로젝트 가져오기

1. [vercel.com](https://vercel.com) 로그인 → **Add New… → Project**.
2. 처음이면 **GitHub 연결**을 물어봅니다. 승인하고 `mandel-17/materials-for-camp` 를 고릅니다 → **Import**.
3. **Configure Project** 화면에서 **한 가지만** 바꿉니다:
   - **Root Directory** → `Edit` → **`vercel-app`** 선택.
   - Framework Preset 은 `Other` 로 그대로 두면 됩니다. (빌드/출력 설정은 `vercel-app/vercel.json` 이 알아서 합니다.)
4. 아직 **Deploy 누르지 마세요.** 먼저 저장소(DB)와 비밀번호를 붙입니다. (지금 배포해도 되지만, 그러면 2·3번 뒤에 한 번 더 재배포해야 합니다.)

---

## 2. Upstash Redis(무료) 연결 — 데이터가 사라지지 않게

이걸 안 붙이면 임시 저장소로 돌아가 **입력한 내용이 사라질 수 있습니다.** 화면 위에 경고 띠가 뜹니다.

1. 프로젝트(또는 대시보드) 상단 **Storage** 탭 → **Create Database** (또는 Marketplace) → **Upstash → Redis**.
2. 무료 플랜으로 데이터베이스를 만들고, **이 프로젝트에 Connect** 합니다.
3. 연결하면 접속용 환경변수(`UPSTASH_REDIS_REST_URL`/`…TOKEN`, 또는 `KV_…`)가 프로젝트에 **자동으로 주입**됩니다. 직접 입력할 필요 없습니다.

> 코드가 `UPSTASH_…` / `KV_…` / `REDIS_…` 세 이름 중 무엇이 와도 인식하도록 되어 있어, 붙이기만 하면 됩니다.

---

## 3. 수정 비밀번호 설정 — `EDIT_PASSWORD`

1. 프로젝트 **Settings → Environment Variables**.
2. 새 변수 추가:
   - **Key**: `EDIT_PASSWORD`
   - **Value**: 서기부끼리만 공유할 **공통 비밀번호** (예: 올해 수련회 표어 등 기억하기 쉬운 것)
   - Environment: **Production**(필요하면 Preview 도) 체크.
3. Save.

> 비밀번호는 **여기 대시보드에만** 넣습니다. 코드나 GitHub 에는 절대 넣지 마세요.
> (선택) 여러 해를 한 DB 로 나눠 쓰려면 `NAMESPACE` 변수(예: `retreat2026`)도 추가할 수 있습니다.

---

## 4. 배포(또는 재배포)

- 1번에서 Deploy 를 눌렀다면: **Deployments → 맨 위 배포 → ⋯ → Redeploy** 로 환경변수를 반영합니다.
- 아직 안 눌렀다면: 지금 **Deploy** 를 누릅니다.
- 1~2분 뒤 `https://<프로젝트이름>.vercel.app` 주소가 나옵니다.

---

## 5. 확인하고 공유하기

1. 주소를 열면 목록이 보입니다(로그인 없이 **열람**만 가능).
2. 오른쪽 위 **수정하려면 로그인** → 공통 비밀번호 입력 → 편집 모드.
3. 항목을 추가/수정/상태변경 해보고, **다른 기기나 시크릿 창**으로 같은 주소를 열어 ~10초 안에 반영되는지 확인.
4. 새로고침해도 내용이 그대로면(=Upstash 연결 성공) 서기부에 주소를 공유하세요.

### 문제가 생기면

| 증상 | 원인 / 해결 |
| --- | --- |
| 위에 노란 경고 띠 "임시 저장소로 동작 중" | Upstash 미연결. **2번**을 하고 재배포. |
| "수정 비밀번호가 설정되지 않아…" | `EDIT_PASSWORD` 미설정. **3번**을 하고 재배포. |
| 로그인해도 안 바뀜 | 비밀번호 오타 확인. 여러 번 틀리면 1분 잠금(잠시 후 재시도). |
| 404 / 함수 오류 | Root Directory 가 `vercel-app` 인지 확인. |

---

## 로컬에서 먼저 돌려보기 (선택)

```bash
cd vercel-app
npm install
npm run dev        # http://localhost:3000 · 기본 비밀번호 test1234
```

자동 점검:

```bash
cd vercel-app
npx playwright install chromium   # 최초 1회
npm test
```
