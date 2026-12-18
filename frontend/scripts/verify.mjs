/** Vérification ciblée : les pages affichent bien les valeurs de l'API réelle. */
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173'
const executablePath =
  '/home/archivist/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'

const browser = await chromium.launch({
  executablePath,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await page.getByText('Références suivies').first().waitFor({ timeout: 60000 })
await page.waitForTimeout(1200)
const synthese = await page.evaluate(() => document.body.innerText.slice(0, 1400))
console.log('=== TABLEAU DE BORD ===\n' + synthese)

await page.goto(`${BASE}/#/pilotage`, { waitUntil: 'networkidle' })
await page.waitForTimeout(3000)
const pilotage = await page.evaluate(() => document.body.innerText.slice(0, 1200))
console.log('\n=== PILOTAGE ===\n' + pilotage)

await browser.close()
