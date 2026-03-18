import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Get ports from environment variables or use defaults
const FRONTEND_PORT = parseInt(process.env.VITE_FRONTEND_PORT || '6969', 10)
const BACKEND_PORT = parseInt(process.env.VITE_BACKEND_PORT || '8888', 10)

export default defineConfig({
  plugins: [react()],
  server: {
    port: FRONTEND_PORT,
    // host: '0.0.0.0', // Allow external connections
    allowedHosts: [
      '.trycloudflare.com', // Allow all Cloudflare tunnel domains
      '.cloudflare.net',    // Allow Cloudflare tunnel domains
      'localhost',
      '127.0.0.1'
    ],
    proxy: {
      '/api': {
        target: `http://localhost:${BACKEND_PORT}`,
        changeOrigin: true,
        timeout: 10000, // 10 second timeout
        // Handle connection errors gracefully
        configure: (proxy, _options) => {
          proxy.on('error', (err, req, res) => {
            // Log but don't crash on proxy errors (connection refused, etc.)
            // This happens when backend is reloading or temporarily unavailable
            if (err.code === 'ECONNREFUSED') {
              // Backend is not available - this is expected during reloads
              console.debug(`[Proxy] Backend unavailable for ${req.url}`);
            } else {
              console.warn(`[Proxy] Error proxying ${req.url}:`, err.message);
            }
            // Don't send response if it's already been sent or closed
            if (!res.headersSent && !res.writableEnded) {
              res.writeHead(502, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Backend temporarily unavailable' }));
            }
          });
        },
      }
    }
  }
})

