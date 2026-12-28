import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'vite'

const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'))
// A shared Worker package must not inherit a developer's Pages host or branding.
for (const key of ['API_BASE', 'TITLE', 'BACKGROUND_IMAGE', 'CSP_API', 'CSP_STATIC']) process.env[key] = ''
const { output } = await build()
const files = output.map(({ fileName }) => fileName).sort()
if (!files.includes('index.html') || files.some((f) => f !== 'index.html' && !f.startsWith('assets/')))
  throw Error('Expected index.html and assets/ only')

// Archive this build's output list, never old hashes left in dist or an existing zip.
const windows = process.platform === 'win32'
const archive = execFileSync(
  windows ? 'tar.exe' : 'zip',
  windows ? ['--format=zip', '-cf', '-', ...files] : ['-q', '-', ...files],
  { cwd: 'dist', windowsHide: true, maxBuffer: 32 * 1024 ** 2 },
)
mkdirSync('preview', { recursive: true })
const path = `preview/${name}-v${version}-dist.zip`
writeFileSync(path, archive)
console.log(`${path} (${files.length} files, ${archive.length} bytes)`)
