# 정리수납 교육 만족도 조사

교육이 끝난 뒤 이용자가 휴대폰으로 만족도 조사에 답하고,
담당자는 `/admin` 주소에서 로그인해 통계와 결과보고서(PDF)를 보는 웹앱입니다.

## 주소
- 이용자 설문: `/?c=회차번호`
- 담당자 관리: `/admin`

## Vercel 환경변수 6개 (Firebase 웹앱 설정값)
- VITE_FIREBASE_API_KEY
- VITE_FIREBASE_AUTH_DOMAIN
- VITE_FIREBASE_PROJECT_ID
- VITE_FIREBASE_STORAGE_BUCKET
- VITE_FIREBASE_MESSAGING_SENDER_ID
- VITE_FIREBASE_APP_ID

## 문항 바꾸기
`src/questions.js` 한 파일만 고치면 설문·통계·보고서가 함께 바뀝니다.
