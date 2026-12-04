/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // 와인 셀러 톤: 기존 slate(푸른 회색)를 붉은 기가 도는 따뜻한 회색으로 교체
      colors: {
        slate: {
          50: '#f7f4f3',
          100: '#f3eeeb',
          200: '#e3dbdd',
          300: '#cfc6c9',
          400: '#9b9095',
          500: '#6d6368',
          600: '#554b51',
          650: '#463d43',
          700: '#3b3139',
          750: '#30282f',
          800: '#2a2329',
          850: '#221c22',
          900: '#19151a',
          950: '#0f0d10',
        },
        wine: {
          DEFAULT: '#c0364f',
          dark: '#8f2338',
          light: '#f29aaa',
        },
        gold: {
          DEFAULT: '#e4b45f',
          dark: '#2a1d07',
        },
      },
      // 손가락으로 쓰는 기기(태블릿 · 휴대폰)에서만 적용: touch:py-3 처럼
      screens: {
        touch: { raw: '(pointer: coarse)' },
      },
      // 글씨 크기: --fs(화면 위 '글씨' 버튼으로 바꿔요) 배율을 곱해요
      fontSize: {
        xs: ['calc(0.75rem * var(--fs, 1))', { lineHeight: 'calc(1rem * var(--fs, 1))' }],
        sm: ['calc(0.875rem * var(--fs, 1))', { lineHeight: 'calc(1.25rem * var(--fs, 1))' }],
        base: ['calc(1rem * var(--fs, 1))', { lineHeight: 'calc(1.5rem * var(--fs, 1))' }],
        lg: ['calc(1.125rem * var(--fs, 1))', { lineHeight: 'calc(1.75rem * var(--fs, 1))' }],
        xl: ['calc(1.25rem * var(--fs, 1))', { lineHeight: 'calc(1.75rem * var(--fs, 1))' }],
        '2xl': ['calc(1.5rem * var(--fs, 1))', { lineHeight: 'calc(2rem * var(--fs, 1))' }],
        '3xl': ['calc(1.875rem * var(--fs, 1))', { lineHeight: 'calc(2.25rem * var(--fs, 1))' }],
      },
      fontFamily: {
        sans: ['Pretendard Variable', 'Pretendard', 'ui-sans-serif', 'system-ui', 'Apple SD Gothic Neo', 'Malgun Gothic', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
