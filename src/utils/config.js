import { ref, computed, reactive } from 'vue'
const meta = (name) => document.querySelector('meta[name="' + name + '"]')?.content
const origins = (meta('apiBase') || location.origin)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => new URL(s).origin)
export const sites = [...new Set(origins)].map((base, index) =>
  reactive({
    base,
    index,
    config: null,
    status: 'connecting',
    paused: false,
    error: '',
    list: null,
  }),
)
export const primary = sites[0]
export const lang = ref(navigator.language.startsWith('zh') ? 'zh' : 'en')
export const t = (zh, en) => (lang.value === 'zh' ? zh : en)
export const title = ref(document.title)
const system = matchMedia('(prefers-color-scheme: dark)')
const darkSystem = ref(system.matches)
system.onchange = (e) => (darkSystem.value = e.matches)
export const preference = ref('auto')
export const dark = computed(() =>
  preference.value === 'auto' ? darkSystem.value : preference.value === 'dark',
)
export const filters = reactive({ needle: '', group: '*' })
export const layout = ref('grid')
export function applyConfig(c) {
  if (['en', 'zh'].includes(c.default_language)) lang.value = c.default_language
  document.documentElement.lang = t('zh-CN', 'en')
  title.value = document.title = c.site_title || document.title || t('服务器监控', 'Server Monitor')
  preference.value = c.preferred_theme || 'auto'
  layout.value = c.theme_options?.island_layout === 'list' ? 'list' : 'grid'
  const image = c.custom_bg || meta('backgroundImage')
  if (image) document.body.style.backgroundImage = 'url(' + JSON.stringify(image) + ')'
  const detectBackground = () =>
    document.documentElement.classList.toggle(
      'custom-bg',
      [null, '::after'].some((p) => getComputedStyle(document.body, p).backgroundImage.includes('url(')),
    )
  detectBackground()
  matchMedia('(max-width: 767px)').addEventListener('change', detectBackground)
}
export const admin = '/admin#/admin'
export const jwt = () => localStorage.getItem('jwt_token')
export const hours = [0.167, 0.5, 1, 6, 12, 24, 48, 96, 168]
export const ranges = () =>
  hours.map((n) => ({
    key: String(n),
    label:
      n < 1
        ? Math.round(n * 60) + t(' 分钟', ' min')
        : n <= 24
          ? n + t(' 小时', ' h')
          : n / 24 + t(' 天', ' d'),
  }))
