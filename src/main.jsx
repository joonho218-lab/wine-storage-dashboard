import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import TeamAccess from './components/TeamAccess.jsx'
import UpdateNotice from './components/UpdateNotice.jsx'

// 앱 설치(홈 화면에 추가)를 위한 서비스 워커 — 배포된 사이트에서만
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <TeamAccess />
    <UpdateNotice />
  </StrictMode>,
)
