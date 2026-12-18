/** Audit précis du padding des cartes : mesure le PREMIER CONTENU réel
 *  (pas le cardBody lui-même) et ignore les cartes volontairement flush
 *  (tableaux bord à bord, padding porté par les cellules). */
import { chromium } from 'playwright-core'

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173'
const executablePath =
  '/home/archivist/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell'

const browser = await chromium.launch({
  executablePath,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })

const ROUTES = [
  ['#/', 'Tableau de bord'],
  ['#/cascade', 'Cascade'],
  ['#/pilotage', 'Pilotage'],
  ['#/controle', 'Controle'],
]

async function auditer(route, nom) {
  await page.goto(`${BASE}/${route}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(3500)

  const res = await page.evaluate(() => {
    const defauts = []
    for (const c of document.querySelectorAll('.card')) {
      // Ignorer les modales (dialog) : hors flux de carte.
      if (c.closest('dialog')) continue

      const rectCarte = c.getBoundingClientRect()
      const body = c.querySelector(':scope > .cardBody')

      // Premier contenu RÉEL : premier élément dans cardBody, sinon premier
      // enfant de la carte hors en-tête.
      const racineContenu = body ?? c
      const contenu = Array.from(racineContenu.children).find(
        (e) => !e.classList.contains('cardHead') && !e.classList.contains('cardBody'),
      )
      if (!contenu) continue

      const flush = c.classList.contains('card-flush')
      const decalageContenu = Math.round(contenu.getBoundingClientRect().left - rectCarte.left)
      const titre = c.querySelector(':scope > .cardHead .cardTitle, .cardTitle')
      const decalageTitre = titre ? Math.round(titre.getBoundingClientRect().left - rectCarte.left) : null

      // Carte flush : le contenu est un tableau bord à bord (padding par cellule),
      // c'est voulu. On ne signale QUE les flush dont le contenu n'est pas un tableau.
      const estTableau = contenu.classList.contains('tableWrap') || contenu.querySelector('.table')
      if (flush && estTableau) continue

      // Défaut : contenu collé à la bordure (< 8 px) ou décalé du titre de > 2 px.
      const colle = decalageContenu < 8
      const desaligne = decalageTitre !== null && Math.abs(decalageTitre - decalageContenu) > 2

      if (colle || desaligne) {
        defauts.push({
          classe: c.className,
          titre: titre ? titre.textContent.slice(0, 45) : '(sans titre)',
          flush,
          contenu: `${contenu.tagName.toLowerCase()}.${contenu.className}`.slice(0, 40),
          decalageTitre,
          decalageContenu,
        })
      }
    }
    return defauts
  })

  console.log(`\n=== ${nom} (${route}) : ${res.length} défaut(s) ===`)
  for (const d of res) console.log('  ' + JSON.stringify(d))
  return res.length
}

let total = 0
for (const [route, nom] of ROUTES) total += await auditer(route, nom)
console.log(`\nTOTAL défauts réels : ${total}`)
await browser.close()
