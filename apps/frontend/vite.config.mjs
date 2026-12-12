import tailwind from '@tailwindcss/vite'
export default {
  plugins: [tailwind()],
  server: {
    strictPort: true,
    proxy: { '/api/': { target: process.env.API_TARGET || 'http://127.0.0.1:3000' } }
  }
}
