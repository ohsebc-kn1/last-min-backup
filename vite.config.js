import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'

function readExampleEnv() {
  try {
    return Object.fromEntries(readFileSync(resolve(process.cwd(), '.env.example'), 'utf8')
      .split(/\r?\n/)
      .map(line => line.match(/^\s*(VITE_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/))
      .filter(Boolean)
      .map(([, key, value]) => [key, value.replace(/^(?:"(.*)"|'(.*)')$/, (_, doubleQuoted, singleQuoted) => doubleQuoted ?? singleQuoted)]))
  } catch {
    return {}
  }
}

export default defineConfig(({ mode }) => {
  const fromEnv = loadEnv(mode, process.cwd(), 'VITE_')
  const fromExample = readExampleEnv()
  const usable = value => value && !/YOUR[-_]|CHANGE[-_]?ME/i.test(value) ? value : ''
  const injected = Object.fromEntries(['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']
    .map(key => [key, usable(process.env[key]) || usable(fromEnv[key]) || usable(fromExample[key]) || ''])
    .map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)]))

  return {
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react()],
  define: injected,
  }
})
