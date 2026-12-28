import { defineConfig, loadEnv } from 'vite'
import { readFileSync } from 'node:fs'
import vue from '@vitejs/plugin-vue'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as icons from 'naive-icons'

// Pre-render repeated icon artwork once, without a React root per metric.
const names =
  'Leaf Seedling Server CloudSun CloudOff ArrowDown ArrowUp Compass Clock Cpu Ram HardDrive ChevronRight Lighthouse PawPrint Flower Starfish Activity Wifi Globe Cat'.split(
    ' ',
  )
const iconPlugin = {
  name: 'island-icons',
  resolveId(id) {
    if (id === 'virtual:island-icons') return '\0' + id
  },
  load(id) {
    if (id !== '\0virtual:island-icons') return
    const sprites = names.map((name) => [
      name,
      renderToStaticMarkup(
        createElement(icons[name + 'Icon'], {
          size: '100%',
          color: 'currentColor',
          strokeWidth: 3,
        }),
      ),
    ])
    return 'export default ' + JSON.stringify(Object.fromEntries(sprites))
  },
}
function origins(value = '') {
  return value
    .split(/[,\s]+/)
    .filter(Boolean)
    .map((src) => {
      const u = new URL(src)
      if (!/^https?:$/.test(u.protocol) || u.origin !== src.replace(/\/$/, ''))
        throw Error('Invalid origin: ' + src)
      return u.origin
    })
}
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export default defineConfig(async ({ mode, command }) => {
  const demo = mode === 'demo' && command === 'serve'
  const env = demo ? {} : loadEnv(mode, process.cwd(), '')
  const bases = origins(env.API_BASE)
  if (mode === 'pages' && !bases.length) throw Error('API_BASE is required for Pages')
  const connect = [...bases, ...origins(env.CSP_API)].flatMap((o) => [o, o.replace(/^http/, 'ws')]).join(' ')
  const files = [...bases, ...origins(env.CSP_STATIC)].join(' ')
  const cloud = 'https://challenges.cloudflare.com'
  const csp = `default-src 'self'; script-src 'self' ${cloud} ${files}; style-src 'self' 'unsafe-inline' ${files}; font-src 'self' data: ${files}; img-src 'self' data: blob: ${files}; frame-src ${cloud}; connect-src 'self' ${cloud} ${connect}; object-src 'none'; base-uri 'self'`
  return {
    base: './',
    publicDir: false,
    plugins: [
      vue(),
      iconPlugin,
      demo && (await import('./demo/plugin.mjs')).default(),
      {
        name: 'theme-html',
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'assets/credits.txt',
            source: readFileSync('THIRD-PARTY.txt', 'utf8'),
          })
        },
        transformIndexHtml(html) {
          const tags = []
          if (bases.length) tags.push({ tag: 'meta', attrs: { name: 'apiBase', content: bases.join(',') } })
          if (env.BACKGROUND_IMAGE)
            tags.push({ tag: 'meta', attrs: { name: 'backgroundImage', content: env.BACKGROUND_IMAGE } })
          if (command === 'build')
            tags.push({
              tag: 'meta',
              attrs: { 'http-equiv': 'Content-Security-Policy', content: csp },
              injectTo: 'head-prepend',
            })
          return {
            html: html.replace('<title></title>', () => '<title>' + escape(env.TITLE || '') + '</title>'),
            tags,
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        onwarn(warn, log) {
          if (warn.code !== 'MODULE_LEVEL_DIRECTIVE' || !warn.message.includes('use client')) log(warn)
        },
      },
    },
  }
})
