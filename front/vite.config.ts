import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    // Mismo origen → sin CORS al hablar con n8n en local.
    proxy: {
      '/webhook': {
        target: 'http://127.0.0.1:5678',
        changeOrigin: true,
      },
    },
  },
})
