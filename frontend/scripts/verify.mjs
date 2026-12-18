/** Vérification du panneau assistant : question réelle, réponse rendue. */
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173'
const executablePath =
  '/home/archivist/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'

const browser = await chromium.launch({
  executablePath,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

const erreurs = []
page.on('console', (m) => {
  if (m.type() === 'error') erreurs.push(m.text())
})
page.on('pageerror', (e) => erreurs.push(String(e)))

// Le panneau assistant vit sur /cascade, /pilotage et /controle (pas sur le
// tableau de bord). On passe par /pilotage : c'est le seul écran avec le
// panneau ET le sélecteur de périmètre, qu'on veut vérifier transmis à l'API.
await page.goto(`${BASE}/#/pilotage`, { waitUntil: 'networkidle' })
await page.waitForTimeout(2500)

// Le panneau est ouvert par défaut (localStorage) ; sinon on l'ouvre.
const saisie = page.locator('#assistant-saisie')
if (!(await saisie.isVisible().catch(() => false))) {
  await page.getByRole('button', { name: /Assistant/i }).first().click()
  await page.waitForTimeout(500)
}
await saisie.waitFor({ state: 'visible', timeout: 15000 })

// Régler le périmètre sur MAG_02 pour vérifier que le magasin est transmis.
await page.selectOption('select', 'MAG_02').catch(() => undefined)
await page.waitForTimeout(400)

await saisie.fill("Combien d'argent dort dans mon magasin depuis plus d'un an ?")
await page.keyboard.press('Enter')

// Attendre la réponse (texte rendu sous la question).
await page.getByText(/Stocks dormants|références dormantes/i).first().waitFor({ state: 'visible', timeout: 90000 })
await page.waitForTimeout(800)

const texte = await page.locator('.assistantPanel').innerText()
console.log('=== PANNEAU ASSISTANT ===')
console.log(texte.slice(0, 2200))

// Contrôles
const checks = {
  'réponse présente': /références dormantes|Stocks dormants/i.test(texte),
  'titre du bloc affiché': /Stocks dormants/i.test(texte),
  'chiffres listés': /chiffres|€/.test(texte),
  'sources affichées': /stocks_magasins\.csv/.test(texte),
  'date des données affichée': /09\/12\/2026|2026-12-09/.test(texte),
  'provenance affichée': /Rédaction/i.test(texte),
  'périmètre MAG_02 pris en compte': /MAG_02/.test(texte),
}
console.log('\n=== CONTRÔLES ===')
for (const [nom, ok] of Object.entries(checks)) console.log(`${ok ? '✔' : '✘'} ${nom}`)
console.log(`\nerreurs console : ${erreurs.length === 0 ? 'aucune' : erreurs.slice(0, 5).join(' | ')}`)

await page.screenshot({ path: '/home/archivist/Repositories/2026-12-equipe-04/captures/07-assistant.png', fullPage: false })
console.log('capture 07-assistant.png')

await browser.close()
