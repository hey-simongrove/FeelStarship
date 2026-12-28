import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: {
    target: 'es2022',
    sourcemap: false,
    minify: 'terser',
    assetsInlineLimit: 100000000,
    terserOptions: {
      compress: {drop_console: true, passes: 2, unsafe_math: true},
      format: { comments: false }
    }
  }
})
