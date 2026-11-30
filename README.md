# BookBinder-FE

학교 도서관 희망도서 신청 서비스의 프론트엔드입니다. 화면은 [BookBinder 백엔드](https://github.com/DsmBookBinder/BookBinder-BE)의 API를 사용합니다.

## 실행

```sh
npm ci
BOOKBINDER_BACKEND_URL=http://127.0.0.1:5000 npm run dev
npm run build
node --test tests/student-api.test.mjs
```

백엔드를 먼저 시작합니다. 개발 서버는 `/api`를 `BOOKBINDER_BACKEND_URL`로 전달합니다. 운영에서는 HTTPS 주소에서 `dist/`를 서빙하고, `/api/`를 백엔드로 전달합니다. 브라우저가 `/books` 같은 경로로 직접 접속하면 `index.html`을 제공합니다. API 오류 응답은 백엔드 응답 그대로 전달합니다.

## 화면

| 경로 | 화면 | 대상 |
| --- | --- | --- |
| `/` | 소개 | 모두 |
| `/login`, `/signup` | 일반 로그인 · 학생 가입 | 학생 |
| `/admin/login` | 관리자 로그인 | 관리자 |
| `/books`, `/books/:bookId` | 도서 검색·신청 및 상세 | 학생 |
| `/notifications` | 알림 | 학생 |
| `/mypage` | 마이페이지 | 로그인한 사용자 |
| `/admin/requests` | 신청 도서 목록 · 조치 · 발주 엑셀 | 관리자 |
| `/admin/budget` | 총 예산 조회 | 관리자 |

세부 동작은 [백엔드 연동 안내](STUDENT_INTEGRATION.md)를 참고하세요.
