/**
 * Captures d'écran du frontend temporaire STOCK-IA (Chromium headless).
 * Écrit dans captures/ à la racine du dépôt.
 */
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:5180'
const OUT = '/home/archivist/Repositories/2026-12-equipe-04/captures'
mkdirSync(OUT, { recursive: true })

const executablePath =
  '/home/archivist/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'

const browser = await chromium.launch({
  executablePath,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 })

const erreurs = []
page.on('console', (m) => {
  if (m.type() === 'error') erreurs.push(m.text())
})
page.on('pageerror', (e) => erreurs.push(String(e)))

async function tab(nom) {
  await page.getByRole('tab', { name: nom }).click()
  await page.waitForTimeout(700)
}

await page.goto(BASE, { waitUntil: 'networkidle' })
await page.waitForTimeout(900)
await page.screenshot({ path: `${OUT}/01-synthese.png`, fullPage: true })
console.log('ok 01-synthese')

// Cascade : chercher « plaquette », attendre les résultats, puis cascader
await tab('Cascade')
await page.getByPlaceholder(/plaquette/i).fill('plaquette')
await page.getByRole('button', { name: /Chercher/i }).click()
await page
  .getByRole('button', { name: /Lancer la cascade/i })
  .first()
  .waitFor({ state: 'visible', timeout: 15000 })
await page.waitForTimeout(500)
await page.screenshot({ path: `${OUT}/02-cascade-recherche.png`, fullPage: true })
console.log('ok 02-cascade-recherche')

const boutons = page.getByRole('button', { name: /Lancer la cascade/i })
await boutons.first().click()
await page.getByText(/Demande\s*:/).first().waitFor({ state: 'visible', timeout: 15000 })
await page.waitForTimeout(500)
await page.screenshot({ path: `${OUT}/03-cascade-resultat.png`, fullPage: true })
console.log('ok 03-cascade-resultat')

await tab('Alertes')
await page.getByText('Liste des alertes').first().waitFor({ state: 'visible', timeout: 20000 })
await page.waitForTimeout(400)
await page.screenshot({ path: `${OUT}/04-alertes.png`, fullPage: true })
console.log('ok 04-alertes')

await tab('Dormants')
await page.getByText('Détail des stocks dormants').first().waitFor({ state: 'visible', timeout: 20000 })
await page.waitForTimeout(400)
// Page très longue (table de plusieurs centaines de lignes) : on capture le
// viewport, pas la page entière, pour rester sous le plafond de 1 Mo.
await page.screenshot({ path: `${OUT}/05-dormants.png`, fullPage: false })
console.log('ok 05-dormants')

// Second cadrage : le tableau des dormants, un peu plus bas dans la page.
await page.mouse.wheel(0, 950)
await page.waitForTimeout(400)
await page.screenshot({ path: `${OUT}/05b-dormants-tableau.png`, fullPage: false })
console.log('ok 05b-dormants-tableau')

await tab('Validation')
// La validation parcourt les 5 CSV côté serveur : on attend l'état « bloquant »
// avant de capturer, sinon on photographie les squelettes de chargement.
await page.getByText('État du dépôt').first().waitFor({ state: 'visible', timeout: 30000 })
await page.waitForTimeout(400)
await page.screenshot({ path: `${OUT}/06-validation.png`, fullPage: false })
console.log('ok 06-validation')

// Cadrage sur la ligne rejetée et le bouton de correction.
await page.evaluate(() => {
  const cible = Array.from(document.querySelectorAll('h3, h2, p')).find((el) =>
    el.textContent?.includes('Lignes rejetées et corrigeables')
  )
  cible?.scrollIntoView({ block: 'start' })
})
await page.waitForTimeout(400)
await page.screenshot({ path: `${OUT}/07-validation-ligne-rejetee.png`, fullPage: false })
console.log('ok 07-validation-ligne-rejetee')

// Contrôle objectif : aucun débordement horizontal à 1280 px sur les onglets.
const debordements = await page.evaluate(() => {
  const d = document.documentElement
  return { scrollWidth: d.scrollWidth, clientWidth: d.clientWidth }
})
console.log(
  `largeur document=${debordements.scrollWidth} viewport=${debordements.clientWidth}` +
    (debordements.scrollWidth > debordements.clientWidth + 1 ? '  DEBORDEMENT' : '  ok')
)

if (erreurs.length > 0) {
  console.log('ERREURS CONSOLE:')
  for (const e of erreurs.slice(0, 10)) console.log('  ' + e)
} else {
  console.log('aucune erreur console')
}

await browser.close()
