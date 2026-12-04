import { useLayoutEffect, useRef } from 'react';

// 한 줄 글씨: 칸보다 길면 글씨를 칸에 맞게 살짝 줄여요 (최소 min배까지, 그래도 길면 …)
// 글씨 크기 버튼(--fs)을 바꾸거나 화면 폭이 바뀌어도 다시 맞춰요.
// grow: 줄 안에서 남는 폭을 차지할지 (메뉴 이름처럼 옆에 숫자가 붙는 곳)
export default function FitText({ children, min = 0.7, grow = true, className = '', title }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let frame = 0;
    const fit = () => {
      el.style.fontSize = '';
      const avail = el.clientWidth;
      const need = el.scrollWidth;
      if (avail > 0 && need > avail + 0.5) {
        const base = parseFloat(getComputedStyle(el).fontSize);
        el.style.fontSize = `${Math.max(base * min, (base * avail) / need) - 0.1}px`;
      }
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); };
    fit();
    const ro = new ResizeObserver(schedule);
    if (el.parentElement) ro.observe(el.parentElement);
    const mo = new MutationObserver(schedule);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    if (document.fonts?.ready) document.fonts.ready.then(schedule);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); mo.disconnect(); };
  }, [children, min]);
  return (
    <span
      ref={ref}
      title={title ?? (typeof children === 'string' ? children : undefined)}
      className={`block min-w-0 text-left whitespace-nowrap overflow-hidden text-ellipsis ${grow ? 'flex-1 basis-0' : ''} ${className}`}
    >
      {children}
    </span>
  );
}
