/** Audit du padding de l'écran de RÉSULTAT de cascade (après lancement). */
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173'
const executablePath =
  '/home/archivist/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'

const browser = await chromium.launch({
  executablePath,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })

await page.goto(`${BASE}/#/cascade`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(2500)

await page.getByPlaceholder(/plaquette/i).fill('plaquette')
await page.getByRole('button', { name: 'Chercher' }).click()
await page.waitForTimeout(2500)
await page.getByRole('button', { name: /Retenir/ }).first().click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: /Lancer la cascade/ }).click()

await page.getByText('Équivalences résolues').first().waitFor({ state: 'visible', timeout: 90000 })
await page.waitForTimeout(2000)

const rapport = await page.evaluate(() => {
  const out = []
  for (const c of document.querySelectorAll('.card')) {
    if (c.closest('dialog')) continue
    const rc = c.getBoundingClientRect()
    const body = c.querySelector(':scope > .cardBody')
    const racine = body ?? c
    const contenu = Array.from(racine.children).find(
      (e) => !e.classList.contains('cardHead') && !e.classList.contains('cardBody'),
    )
    if (!contenu) continue
    const titre = c.querySelector(':scope > .cardHead .cardTitle, .cardTitle')

    // Contenu collé à la bordure ?
    const decContenu = Math.round(contenu.getBoundingClientRect().left - rc.left)
    const decTitre = titre ? Math.round(titre.getBoundingClientRect().left - rc.left) : null
    const estTableau = contenu.classList.contains('tableWrap') || !!contenu.querySelector('.table')
    const flush = c.classList.contains('card-flush')

    out.push({
      classe: c.className.slice(0, 60),
      titre: titre ? titre.textContent.slice(0, 42) : '(sans titre)',
      contenu: `${contenu.tagName.toLowerCase()}.${contenu.className}`.slice(0, 44),
      decTitre,
      decContenu,
      flush,
      estTableau,
      defaut: !(flush && estTableau) && (decContenu < 8 || (decTitre !== null && Math.abs(decTitre - decContenu) > 2)),
    })
  }

  // Éléments internes qui dépassent ou touchent le bord de leur carte.
  const debordements = []
  for (const c of document.querySelectorAll('.card')) {
    if (c.closest('dialog')) continue
    const rc = c.getBoundingClientRect()
    for (const el of c.querySelectorAll('*')) {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      if (r.left < rc.left - 1 || r.right > rc.right + 1) {
        debordements.push({
          carte: (c.querySelector('.cardTitle')?.textContent ?? c.className).slice(0, 36),
          element: `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 50),
          depasseGauche: Math.round(rc.left - r.left),
          depasseDroite: Math.round(r.right - rc.right),
        })
        break
      }
    }
  }
  return { out, debordements }
})

console.log('=== CARTES DU RESULTAT ===')
for (const c of rapport.out) console.log((c.defaut ? '✘ ' : '  ') + JSON.stringify(c))
console.log('\n=== DEBORDEMENTS ===')
for (const d of rapport.debordements) console.log('  ' + JSON.stringify(d))
console.log(`\ndefauts=${rapport.out.filter((c) => c.defaut).length} debordements=${rapport.debordements.length}`)

await page.screenshot({ path: '/home/archivist/Repositories/2026-12-equipe-04/captures/03-cascade-resultat.png', fullPage: false })
console.log('capture 03-cascade-resultat.png refaite')
await browser.close()
