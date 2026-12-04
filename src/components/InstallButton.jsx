import { useEffect, useState } from 'react';

// '앱으로 설치' 버튼
// - 안드로이드 · PC 크롬/엣지: 브라우저 설치 창을 바로 띄워요
// - 아이폰 · 아이패드(사파리): 설치 창이 없어서 '홈 화면에 추가' 방법을 보여 줘요
// - 이미 앱으로 열었으면 버튼을 숨겨요
let deferred = null;
const listeners = new Set();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    listeners.forEach((fn) => fn());
  });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((fn) => fn()); });
}

const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export default function InstallButton() {
  const [, force] = useState(0);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);

  if (isStandalone()) return null;
  const ios = isIOS();
  if (!deferred && !ios) return null;

  const install = async () => {
    if (deferred) {
      deferred.prompt();
      try { await deferred.userChoice; } catch { /* 취소해도 괜찮아요 */ }
      deferred = null;
      force((n) => n + 1);
    } else {
      setHelp(true);
    }
  };

  return (
    <>
      <button type="button" onClick={install} className="px-2 py-0.5 rounded-md border border-wine/70 text-rose-200">앱으로 설치</button>
      {help && (
        <div className="fixed inset-0 z-[90] bg-black/70 flex items-end sm:items-center justify-center p-3" onClick={() => setHelp(false)}>
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-700 p-5 text-slate-200" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-bold text-white">홈 화면에 앱으로 추가하기</h3>
            <ol className="mt-3 space-y-2 text-sm leading-relaxed list-decimal pl-5">
              <li>사파리 아래쪽(아이패드는 위쪽)의 <b>공유 버튼</b>(네모에 위쪽 화살표)을 눌러요.</li>
              <li>목록을 내려서 <b>홈 화면에 추가</b>를 눌러요.</li>
              <li>오른쪽 위 <b>추가</b>를 누르면 홈 화면에 와인잔 아이콘이 생겨요.</li>
            </ol>
            <p className="mt-3 text-xs text-slate-400">크롬 등 다른 브라우저에서는 이 메뉴가 없을 수 있어요. 사파리로 열어 주세요.</p>
            <button type="button" onClick={() => setHelp(false)} className="mt-4 w-full py-2.5 rounded-xl bg-wine text-white text-sm font-bold">알겠어요</button>
          </div>
        </div>
      )}
    </>
  );
}
