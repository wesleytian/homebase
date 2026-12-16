/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: { environment: 'jsdom', setupFiles: ['tests/setup.ts'], env: { VITE_SAMPLE: '1' }, testTimeout: 20000 },
})
