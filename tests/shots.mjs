import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const output = process.argv.includes('--docs') ? 'docs' : 'preview'
mkdirSync(output, { recursive: true })
const browser = await chromium.launch(
  process.env.BROWSER_PATH
    ? { executablePath: process.env.BROWSER_PATH }
    : { channel: process.env.BROWSER_CHANNEL || 'msedge' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1760, height: 990 }, locale: 'zh-CN' })
  page.on('console', (msg) => {
    if (['warning', 'error'].includes(msg.type())) console.log(msg.text().slice(0, 300))
  })
  page.on('pageerror', (e) => console.log(e.message))
  await page.goto('http://127.0.0.1:5173/#/')
  const shot = async (name, fullPage = true) => {
    await page.waitForTimeout(1200)
    await page.evaluate(() => document.fonts.ready)
    console.log(
      name,
      await page.evaluate(() => [
        document.documentElement.scrollWidth,
        innerWidth,
        document.body.innerText.slice(0, 120),
      ]),
    )
    await page.screenshot({ path: output + '/' + name + '.png', fullPage, animations: 'disabled' })
  }
  const chooseSort = async (label) => {
    await page.locator('.sort-select').click()
    await page.getByRole('option', { name: label, exact: true }).click()
    await page.mouse.move(0, 0)
  }
  await page.locator('.connection.live').waitFor()
  await page.locator('a.server').nth(5).waitFor()
  // The store uses a 16:9 thumbnail. Keep the complete grid available in the README.
  await shot('dashboard', false)
  await page.setViewportSize({ width: 1440, height: 1024 })
  await shot('dashboard-full')
  await page.setViewportSize({ width: 390, height: 1020 })
  await chooseSort('内存')
  await page.locator('.sort-direction button').click()
  await page.mouse.move(0, 0)
  await shot('mobile', false)
  await page.setViewportSize({ width: 1350, height: 920 })
  await chooseSort('默认排序')
  await page.locator('.theme-switch button').click()
  await page.locator('.probes .probe-uptime button').nth(10).hover()
  await page.locator('.probes .probe-uptime [role="tooltip"]').waitFor()
  await shot('probes')
  await page.locator('.theme-switch button').click()
  await page.locator('.theme-switch button').click()
  await page.locator('a.server h2').nth(1).click()
  await page.mouse.move(0, 0)
  await page.locator('.charts .plot svg').nth(2).waitFor()
  await shot('detail')
  await page.locator('.theme-switch button').click()
  await page.locator('.charts .plot svg').nth(2).hover({ position: { x: 160, y: 56 } })
  await shot('night')
} finally {
  await browser.close()
}
