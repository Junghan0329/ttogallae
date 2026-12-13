import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// 배포(GitHub Pages)는 https://junghan0329.github.io/ttogallae/ 아래에서 돈다.
// Vercel 은 도메인 맨 앞(/)에서 돌므로 VERCEL 환경변수가 있으면 '/'.
// 다른 주소로 배포하면 BASE_PATH 환경변수로 바꿀 수 있다.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? (process.env.BASE_PATH ?? (process.env.VERCEL ? '/' : '/ttogallae/')) : '/',
  plugins: [react(), tailwindcss()],
  server: { host: true },
}))
