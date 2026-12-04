import { useEffect, useRef, useState } from 'react';

// 새 버전 알림: 앱(홈 화면)으로 쓰면 새로고침 버튼이 없어서,
// 화면으로 돌아올 때 새 버전이 올라왔는지 확인하고 '새로고침' 띠를 보여 줘요.
const scriptOf = (html) => (html.match(/\/assets\/index-[\w-]+\.js/) || [])[0] || null;

export default function UpdateNotice() {
  const [ready, setReady] = useState(false);
  const current = useRef(null);
  const lastCheck = useRef(0);

  useEffect(() => {
    if (!import.meta.env.PROD) return undefined;
    current.current = scriptOf(document.documentElement.outerHTML);
    const check = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck.current < 5 * 60 * 1000) return;
      lastCheck.current = Date.now();
      try {
        const html = await (await fetch(`/?v=${Date.now()}`, { cache: 'no-store' })).text();
        const latest = scriptOf(html);
        if (latest && current.current && latest !== current.current) setReady(true);
      } catch { /* 인터넷이 끊겼으면 다음에 다시 확인해요 */ }
    };
    lastCheck.current = Date.now();
    document.addEventListener('visibilitychange', check);
    const t = setInterval(check, 30 * 60 * 1000);
    return () => { document.removeEventListener('visibilitychange', check); clearInterval(t); };
  }, []);

  if (!ready) return null;
  return (
    <button type="button" onClick={() => location.reload()}
      className="fixed left-1/2 -translate-x-1/2 bottom-[calc(76px+env(safe-area-inset-bottom,0px))] lg:bottom-5 z-[80] px-4 py-2.5 rounded-full bg-gold text-gold-dark text-sm font-bold shadow-xl">
      새 버전이 있어요 · 눌러서 새로고침
    </button>
  );
}
