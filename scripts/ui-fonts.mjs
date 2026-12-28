import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import subsetFont from 'subset-font'

// Only the UI's own text belongs in the build. Never send site data to a font service.
function uiCharacters() {
  const files = readdirSync('src', { recursive: true })
    .filter((name) => /\.(js|vue)$/.test(name))
    .map((name) => join('src', name))
  const source = [...files, 'index.html', 'vite.config.js'].map((f) => readFileSync(f, 'utf8')).join('')
  return [...new Set(source.match(/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/gu))].sort().join('')
}

export const uiFonts = {
  name: 'island-ui-fonts',
  enforce: 'pre',
  async transform(css, id) {
    if (!id.replaceAll('\\', '/').endsWith('/animal-island-ui/dist/index.css')) return
    const text = uiCharacters()
    const dir = 'node_modules/.cache/island-fonts'
    mkdirSync(dir, { recursive: true })
    let count = 0
    for (const [url, path, weight] of css.matchAll(
      /url\(["']?(\.?\/?files\/noto-sans-sc-chinese-simplified-(\d+)-[^)"']+\.woff2)["']?\)/g,
    )) {
      const source = readFileSync(join(dirname(id), path))
      const key = createHash('sha256').update(source).update(text).digest('hex').slice(0, 12)
      const file = dir + '/island-cjk-' + weight + '-' + key + '.woff2'
      if (!existsSync(file)) writeFileSync(file, await subsetFont(source, text, { targetFormat: 'woff2' }))
      css = css.replace(url, 'url("/' + file + '")')
      count++
    }
    if (!count) this.error('No Noto Sans SC font faces found in animal-island-ui/style')
    return css
  },
}
