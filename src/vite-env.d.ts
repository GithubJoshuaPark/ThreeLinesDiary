/// <reference types="vite/client" />

declare global {
  interface Window {
    /** 앱 내 2단 스플래시가 시작된 시각(ms) — PwaSplash.tsx 가 모듈 로드 시점에 기록 */
    __pwaSplashAt?: number;
  }
}

export {};
