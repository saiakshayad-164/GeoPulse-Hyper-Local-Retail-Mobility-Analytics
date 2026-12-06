import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

const rootDir = import.meta.dirname

export default defineConfig({
  plugins: [react()],
  define: {
    global: 'window',
    'process.env': {},
  },
  resolve: {
    dedupe: ['react', 'react-dom', 'styled-components'],
    alias: {
      react: path.resolve(rootDir, 'node_modules/react'),
      'react-dom': path.resolve(rootDir, 'node_modules/react-dom'),
      'styled-components': path.resolve(rootDir, 'node_modules/styled-components'),
      assert: path.resolve(rootDir, 'src/assertShim.js'),
    },
  },
})