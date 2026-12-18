/**
 * Captures d'écran du front STOCK-IA connecté à l'API (branche feat/backend-poc).
 * Chromium headless, écrit dans captures/ à la racine du dépôt.
 */
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173'
const OUT = '/home/archivist/Repositories/2026-12-equipe-04/captures'
mkdirSync(OUT, { recursive: true })

const executablePath =
  '/home/archivist/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'

const browser = await chromium.launch({
  executablePath,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })

const erreurs = []
page.on('console', (m) => {
  if (m.type() === 'error') erreurs.push(m.text())
})
page.on('pageerror', (e) => erreurs.push(String(e)))

const attendre = async (texte, timeout = 60000) => {
  await page.getByText(texte).first().waitFor({ state: 'visible', timeout })
  await page.waitForTimeout(600)
}

// 1. Tableau de bord
await page.goto(`${BASE}/#/`, { waitUntil: 'networkidle' })
await attendre('Références suivies')
await page.screenshot({ path: `${OUT}/01-tableau-de-bord.png`, fullPage: true })
console.log('ok 01-tableau-de-bord')

// 2. Cascade : recherche d'une pièce puis cascade
await page.goto(`${BASE}/#/cascade`, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
await page.getByPlaceholder(/plaquette/i).fill('plaquette')
await page.getByRole('button', { name: 'Chercher' }).click()
await attendre('Résultats de recherche')
await page.screenshot({ path: `${OUT}/02-cascade-recherche.png`, fullPage: true })
console.log('ok 02-cascade-recherche')

// Retenir la première pièce proposée, puis lancer la cascade.
await page.getByRole('button', { name: /Retenir/ }).first().click()
await page.waitForTimeout(300)
await page.getByRole('button', { name: /Lancer la cascade/ }).click()
await attendre('Équivalences résolues', 90000)
await page.screenshot({ path: `${OUT}/03-cascade-resultat.png`, fullPage: true })
console.log('ok 03-cascade-resultat')

// 3. Pilotage : prévisions + dormants
await page.goto(`${BASE}/#/pilotage`, { waitUntil: 'networkidle' })
await attendre('Prévision de consommation', 120000)
await page.waitForTimeout(800)
await page.screenshot({ path: `${OUT}/04-previsions.png`, fullPage: true })
console.log('ok 04-previsions')

await attendre('Stocks dormants', 120000)
await page.waitForTimeout(600)
// Le défilement est interne à `.appContent` (shell 100vh) : on amène le
// panneau « Stocks dormants » en tête de la zone visible avant de capturer.
await page.evaluate(() => {
  const zone = document.querySelector('.appContent')
  const titre = Array.from(document.querySelectorAll('h2')).find((h) =>
    h.textContent?.includes('Stocks dormants'),
  )
  if (zone && titre) zone.scrollTop = titre.getBoundingClientRect().top + zone.scrollTop - 120
})
await page.waitForTimeout(600)
// Tableau très long : viewport seulement, pour rester sous le plafond de 1 Mo.
await page.screenshot({ path: `${OUT}/05-dormants.png`, fullPage: false })
console.log('ok 05-dormants')

// 4. Contrôle : onglet « Validation du dépôt »
await page.goto(`${BASE}/#/controle`, { waitUntil: 'networkidle' })
await attendre('Propositions en attente')
await page.getByRole('tab', { name: 'Validation du dépôt' }).click()
await attendre('État du dépôt', 60000)
await page.screenshot({ path: `${OUT}/06-validation-depot.png`, fullPage: false })
console.log('ok 06-validation-depot')

// Contrôle objectif : aucun débordement horizontal à 1440 px.
const debord = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
}))
console.log(
  `largeur document=${debord.scrollWidth} viewport=${debord.clientWidth}` +
    (debord.scrollWidth > debord.clientWidth + 1 ? '  DEBORDEMENT' : '  ok'),
)

if (erreurs.length > 0) {
  console.log('ERREURS CONSOLE:')
  for (const e of erreurs.slice(0, 12)) console.log('  ' + e)
} else {
  console.log('aucune erreur console')
}

await browser.close()
