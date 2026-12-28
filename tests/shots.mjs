import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
mkdirSync('preview', { recursive: true })
const browser = await chromium.launch(
  process.env.BROWSER_PATH
    ? { executablePath: process.env.BROWSER_PATH }
    : { channel: process.env.BROWSER_CHANNEL || 'msedge' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1024 } })
  page.on('console', (msg) => {
    if (['warning', 'error'].includes(msg.type())) console.log(msg.text().slice(0, 300))
  })
  page.on('pageerror', (e) => console.log(e.message))
  await page.goto('http://127.0.0.1:5173/#/')
  const shot = async (name, fullPage = true) => {
    await page.waitForTimeout(550)
    await page.evaluate(() => document.fonts.ready)
    console.log(
      name,
      await page.evaluate(() => [
        document.documentElement.scrollWidth,
        innerWidth,
        document.body.innerText.slice(0, 120),
      ]),
    )
    await page.screenshot({ path: 'preview/' + name + '.png', fullPage })
  }
  await page.locator('a.server').first().waitFor()
  await shot('dashboard')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('mobile', false)
  await page.setViewportSize({ width: 1350, height: 920 })
  await page.locator('a.server').first().click({ timeout: 3000 })
  await shot('detail')
  await page.locator('.actions .icon button').click({ timeout: 3000 })
  await shot('night', false)
} finally {
  await browser.close()
}
