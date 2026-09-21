# DSS 웹사이트

작업지시서(2026-09-03, 담당 허진호) 기준 신규 제작본. 정적 사이트 + 의존성 없는 Node 빌드.

```
node build.mjs        # → dist/ko, dist/zh, dist/ja, dist/en  (dist/index.html 이 언어별 홈으로 이동)
```
`dist/` 폴더를 그대로 웹서버에 올리면 됩니다. 작업 재개 시에는 [작업현황.md](작업현황.md) 를 먼저 보세요.

## 로컬 미리보기 서버

```
cd C:\Users\user\dss-website
node serve.mjs
```
- 실행하면 먼저 빌드(`build.mjs`)를 하고, **http://localhost:8080/** 에서 사이트를 띄웁니다 (`/` → 언어별 홈으로 이동. 한국어 http://localhost:8080/ko/ · 중국어 http://localhost:8080/zh/ · 일본어 http://localhost:8080/ja/ · 영어 http://localhost:8080/en/).
- 종료: 서버를 띄운 터미널에서 `Ctrl+C`
- 소스(`src/`, `assets/`)를 고친 뒤에는 서버를 껐다 다시 켜면 재빌드됩니다. (서버를 켠 채로 `node build.mjs` 만 다시 실행해도 되고, 브라우저 새로고침으로 반영)
- 포트 변경 — PowerShell: `$env:PORT=3000; node serve.mjs` / Git Bash: `PORT=3000 node serve.mjs`
- 이 PC에서만 접속되도록 `127.0.0.1` 에만 바인딩되어 있습니다 (사내 다른 PC에서는 접속 불가).
- Node.js 외에 설치할 것은 없습니다.

## 구조

| 경로 | 내용 |
|---|---|
| `src/pages/<언어>/*.html` | 페이지 본문 — `ko`(한국어) · `zh`(简体中文) · `ja`(日本語) · `en`(English). 첫 줄 `<!-- title: … \| desc: … -->` |
| `src/i18n/<언어>.json` | 메뉴·버튼·표 머리글 등 공통 문구 |
| `src/data/site.json` | 주소·전화·이메일 등 → 헤더/푸터/연락처/각 페이지에 일괄 반영 |
| `src/data/products.json` | 취급제품 (브랜드/품목 분류 자동) |
| `src/data/resources.json` | 자료실 목록. PDF는 `assets/files/` 에 넣으면 다운로드 활성화 |
| `src/data/careers.json` | 채용 공고 → `careers.html` 목록 + `careers/<id>.html` 상세 자동 생성 |
| `assets/css/site.css` | 디자인. 컬러는 맨 위 `:root` 토큰만 교체 |
| `src/preview/` | 검토용 시안 페이지 → `dist/preview/` (메뉴에 연결 안 됨). 예: 홈 메인 시안 http://localhost:8080/preview/hero-candidates.html · 디자인 레드팀 검토표 http://localhost:8080/preview/redteam.html |
| `design/source/` | 원본 자료 보관 — dss21.com 메인 세계지도 원본, MORE 버튼 제거 스크립트, 레드팀 캡처 표시 도구 |
| `assets/img/` | 사진. **사진 슬롯에 표시된 파일명**(예: `repair-bench.jpg`)으로 넣고 다시 빌드하면 자동 교체 |

## 작성 규칙

- **미확정 문구**는 `[항목명 · 필요 분량]` 으로 적습니다. 빌드 시 노란 표시로 렌더링됩니다. 확정되면 대괄호째 교체.
- **사진 자리**: 페이지 안의 `{{img:슬롯명|설명|비율}}`. 파일이 없으면 **아무것도 표시하지 않고**(레드팀 04), `assets/img/<슬롯명>.jpg` 를 넣고 다시 빌드하면 그 자리에 나타납니다. 사진만 모은 섹션(`data-photo-section`)은 사진이 하나도 없으면 섹션째 숨고, 페이지 안 목차의 해당 탭도 함께 빠집니다.
- **섹션 숨기기**: `<section ... data-hide>` 는 빌드에서 제외 (예: 회사소개 > 보유 인증 — 인증 목록 확정 후 `data-hide` 삭제).
- **취급 브랜드 로고**: `assets/img/brand-<브랜드id>.png`(또는 svg) 를 넣으면 홈의 브랜드 띠가 글자 대신 로고로 바뀝니다 (id 는 `products.json` 의 `brands[].id`, 예: `brand-kyosan.png`).
- **헤더 메뉴**: 수리 서비스·필드 서비스는 헤더 메뉴에서만 빠져 있음(레드팀 07). 페이지와 홈 카드·푸터 링크는 그대로. 다시 넣으려면 `build.mjs` 의 `PAGES` 에서 `header: false` 삭제.
- **검토 모드**: 이 PC 미리보기(localhost)에서만 왼쪽 아래에 버튼이 보이며, 누르면 노란 미확정 표시가 차분한 점선 글자로 바뀝니다. 실제 서버에 올리면 버튼은 나타나지 않습니다.
- **제품 사진 삭제**: `products.json` 의 해당 품목 `image` 를 `null` 로 → 품목명 타일(대체 레이아웃)로 표시.
- **지도**: `site.json` 의 `mapEmbedUrl` 에 지도 퍼가기 URL 입력.
- **데이터의 다국어 값**: `src/data/*.json` 의 값이 문자열이면 모든 언어 공통(모델명·전화번호 등), `{ "ko": …, "zh": …, "ja": …, "en": … }` 객체면 언어별로 표시됩니다.
- **페이지 문구를 고칠 때**는 `ko`·`zh`·`ja`·`en` 네 폴더의 같은 파일을 함께 고쳐야 합니다 (구조·사진 슬롯명은 네 언어 동일).

## 다국어 (한국어 · 简体中文 · 日本語 · English)

- 헤더 오른쪽 지구본 언어 메뉴에서 전환. **같은 페이지의 다른 언어판**으로 이동합니다 (예: 일본어 수리 서비스 → 중국어 수리 서비스).
- 루트 주소(`/`) 접속 시: 전에 고른 언어 → 브라우저 언어(중국어/일본어/영어) → 한국어 순으로 자동 이동.
- 중국어는 **简体(간체)** 기준 (`lang="zh-CN"`). 중·일 페이지에는 해당 언어 글꼴과 줄바꿈 규칙을 따로 적용합니다.
- 중·일·영 문구는 초안 번역입니다. 공개 전 원어민 검수를 권장합니다.
- **영문**(2026-09-21 추가): 상호는 `DSS Co., Ltd.`, 대표는 `Heo Seok-woo` 로 표기합니다 (`src/data/site.json` 의 `ceo.en`).
- **언어를 더 추가할 때**: `src/i18n/<언어>.json` + `src/pages/<언어>/*.html` 을 만들고 `src/data/*.json` 의 다국어 객체에 해당 키를 넣은 뒤 `node build.mjs` — 언어 메뉴·hreflang·루트 자동 이동이 모두 따라옵니다. 페이지 없이 메뉴에 '준비중'으로만 예고하려면 `build.mjs` 의 `PLANNED` 에 넣으세요.

## 제외 사항 (작업지시서 5항 반영)

- 문의 폼·견적 요청 폼·지원서 폼 없음 — 모두 전화·이메일 안내
- 회사 엠블럼 미사용 — 텍스트 워드마크(`DSS` + 앰버 점 + 상호 · Since 2006)만 사용

## 발주처 확인 필요 (TBD) ↔ 반영 위치

| # | 항목 | 채울 곳 |
|---|---|---|
| 1 | 취급제품 전체 목록·브랜드 | `products.json` |
| 2 | 삭제할 제품 사진 | `products.json` `image: null` |
| 3 | 필드 서비스 상세(범위·지역·유지보수 상품) | `field-service.html` (유지보수 상품 없으면 표 섹션 삭제) |
| 4 | 5M+1E 고객용 표기 | `repair.html` `#reliability` — 현재 초안: 작업자·설비·자재·방법·측정·환경 6요소 설명 |
| 5 | 브랜드 컬러·워드마크 시안 | `site.css` `:root` / `build.mjs` `wordmark()` — **레드팀 선택 B안 적용**: 딥 스카이 #1487CC + 앰버 포인트, 워드마크 "DSS + ㈜디에스에스 · Since 2006" |
| 6 | 채용 운영 방식(상시 여부) | `careers.json` `status` (open / always / closed) |
| 7 | 수리 접수 폼 | 지시대로 **미포함**. 추후 필요 시 별도 결정 |
