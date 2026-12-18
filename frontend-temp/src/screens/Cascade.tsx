import { useState } from 'react'
import { CheckCircle2, CornerDownRight, Loader2, Package, Search, Store, Truck } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Separator,
} from '@/components/ui/core'
import { Select } from '@/components/ui/select'
import { api, type Cascade as ResultatCascade, type RechercheReponse } from '@/lib/api'
import { formatEuro, formatNombre } from '@/lib/utils'
import {
  BadgeResultat,
  Chargement,
  EtatVide,
  GrandeurValeur,
  SectionTitre,
  SourcesBloc,
  useAsync,
} from '@/components/ui1'

const niveauTitre: Record<number, string> = {
  1: 'Niveau 1 · Stock local',
  2: 'Niveau 2 · Mutualisation entre magasins',
  3: 'Niveau 3 · Fournisseurs',
}

const niveauIcone = (n: number) => {
  if (n === 1) return <Store className="size-4" />
  if (n === 2) return <CornerDownRight className="size-4" />
  return <Truck className="size-4" />
}

export default function Cascade() {
  const referentiel = useAsync(() => api.referentiel(), [])
  const [magasin, setMagasin] = useState('MAG_01')
  const [quantite, setQuantite] = useState(4)
  const [requete, setRequete] = useState('')
  const [resultats, setResultats] = useState<RechercheReponse | null>(null)
  const [rechercheEnCours, setRechercheEnCours] = useState(false)
  const [reference, setReference] = useState<string | null>(null)
  const [resultat, setResultat] = useState<ResultatCascade | null>(null)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const magasins = referentiel.data?.magasins ?? []

  async function chercher() {
    if (!requete.trim()) return
    setRechercheEnCours(true)
    setErreur(null)
    try {
      setResultats(await api.recherche(requete.trim()))
      setReference(null)
      setResultat(null)
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e))
    } finally {
      setRechercheEnCours(false)
    }
  }

  async function lancerCascade(ref: string) {
    setReference(ref)
    setEnCours(true)
    setErreur(null)
    try {
      setResultat(await api.cascade({ magasin, reference: ref, quantite }))
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e))
    } finally {
      setEnCours(false)
    }
  }

  return (
    <div className="space-y-5">
      <SectionTitre
        titre="Cascade d'approvisionnement"
        description="Stock local, puis mutualisation entre magasins, puis fournisseurs. Chaque niveau dit ce qu'il peut couvrir, et pourquoi."
      />

      <Card>
        <CardContent className="grid gap-4 p-5 md:grid-cols-[1fr_180px_auto] md:items-end">
          <div className="space-y-2">
            <Label htmlFor="recherche">Rechercher une référence ou une désignation</Label>
            <div className="flex gap-2">
              <Input
                id="recherche"
                placeholder="ex. plaquette, batterie, 0710-00023"
                value={requete}
                onChange={(e) => setRequete(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void chercher()
                }}
              />
              <Button variant="secondary" onClick={() => void chercher()} disabled={rechercheEnCours}>
                {rechercheEnCours ? <Loader2 className="animate-spin" /> : <Search />}
                Chercher
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="magasin">Magasin demandeur</Label>
            <Select id="magasin" value={magasin} onChange={(e) => setMagasin(e.target.value)}>
              {magasins.map((m) => (
                <option key={m.idMagasin} value={m.idMagasin}>
                  {m.idMagasin} · {m.zoneAnon ?? '—'}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="quantite">Quantité</Label>
            <Input
              id="quantite"
              type="number"
              min={1}
              className="w-28"
              value={quantite}
              onChange={(e) => setQuantite(Math.max(1, Number(e.target.value) || 1))}
            />
          </div>
        </CardContent>
      </Card>

      {erreur && <EtatVide titre="La requête a échoué" message={erreur} erreur />}

      {resultats && (
        <Card>
          <CardHeader>
            <CardTitle>Résultats de recherche</CardTitle>
            <CardDescription>
              {resultats.resultats.length} référence(s) · cliquez pour lancer la cascade.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {resultats.resultats.length === 0 ? (
              <EtatVide titre="Aucune référence trouvée" message="Essayez un mot plus court ou une référence exacte." />
            ) : (
              resultats.resultats.slice(0, 12).map((r) => (
                <div
                  key={r.idPiece}
                  className="flex items-center gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-muted/40"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{r.designation}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {r.idPiece} · {r.categorie} · score {r.score}
                    </p>
                  </div>
                  {reference === r.idPiece && <Badge variant="default">Sélectionné</Badge>}
                  <Button size="sm" onClick={() => void lancerCascade(r.idPiece)} disabled={enCours}>
                    Lancer la cascade
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {enCours && <Chargement lignes={3} />}

      {resultat && !enCours && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>
                    Demande : {resultat.demande.quantite} × {resultat.demande.reference}
                  </CardTitle>
                  <CardDescription>
                    Magasin demandeur {resultat.demande.idMagasin} · données au {resultat.dateDonnees}
                  </CardDescription>
                </div>
                {resultat.recommandation ? (
                  <Badge variant="success">
                    <CheckCircle2 /> Recommandation : {resultat.recommandation.nature}
                  </Badge>
                ) : (
                  <Badge variant="destructive">Aucune recommandation</Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {resultat.equivalentes.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Références équivalentes</p>
                  <div className="space-y-1.5">
                    {resultat.equivalentes.map((e) => (
                      <div key={e.idPiece} className="rounded-md border border-border bg-muted/30 p-2.5">
                        <p className="font-mono text-xs font-medium">{e.idPiece}</p>
                        <p className="text-xs text-muted-foreground">{e.justification}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <Separator />

              <div className="space-y-3">
                {resultat.niveaux.map((n) => (
                  <div key={n.niveau} className="rounded-lg border border-border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-2 text-sm font-semibold">
                        {niveauIcone(n.niveau)} {niveauTitre[n.niveau]}
                      </p>
                      <BadgeResultat resultat={n.resultat} />
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">{n.detail}</p>

                    {n.niveau === 1 && (
                      <div className="mt-3 grid gap-2 sm:grid-cols-3">
                        <div className="rounded-md bg-muted/50 p-2.5">
                          <p className="text-xs text-muted-foreground">Disponible</p>
                          <p className="text-sm font-medium tabular-nums">
                            {formatNombre(n.quantiteDisponible ?? 0)}
                          </p>
                        </div>
                        <div className="rounded-md bg-muted/50 p-2.5">
                          <p className="text-xs text-muted-foreground">Référence retenue</p>
                          <p className="font-mono text-sm">{n.referenceRetenue ?? '—'}</p>
                        </div>
                        <div className="rounded-md bg-muted/50 p-2.5">
                          <p className="text-xs text-muted-foreground">Couverture restante</p>
                          <p className="text-sm font-medium">
                            <GrandeurValeur g={n.couvertureRestanteJours} format="jours" />
                          </p>
                        </div>
                      </div>
                    )}

                    {n.niveau === 2 && (
                      <div className="mt-3 space-y-2">
                        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                          <span>Couverte : <strong className="text-foreground">{formatNombre(n.quantiteCouverte ?? 0)}</strong></span>
                          <span>Coût : <strong className="text-foreground">{formatEuro(n.coutTotalEuros ?? 0)}</strong></span>
                          <span>Délai : <strong className="text-foreground">{n.delaiJours ?? 0} j</strong></span>
                        </div>
                        {(n.candidats ?? []).length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="text-xs uppercase text-muted-foreground">
                                  <th className="py-1 text-left">Magasin cédant</th>
                                  <th className="py-1 text-right">Cessible</th>
                                  <th className="py-1 text-right">Coût transfert</th>
                                  <th className="py-1 text-right">Délai</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(n.candidats ?? []).map((c) => (
                                  <tr key={`${c.idMagasin}-${c.idPiece}`} className="border-t border-border/60">
                                    <td className="py-1.5 font-mono text-xs">{c.idMagasin}</td>
                                    <td className="py-1.5 text-right tabular-nums">{formatNombre(c.quantiteCessible)}</td>
                                    <td className="py-1.5 text-right tabular-nums">{formatEuro(c.coutTransfert)}</td>
                                    <td className="py-1.5 text-right tabular-nums">{c.delaiTransfertJours} j</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {n.niveau === 3 && (
                      <div className="mt-3 space-y-2">
                        {(n.offres ?? []).length === 0 ? (
                          <p className="text-xs text-muted-foreground">Aucune offre à comparer.</p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="text-xs uppercase text-muted-foreground">
                                  <th className="py-1 text-left">Fournisseur</th>
                                  <th className="py-1 text-right">Prix unit.</th>
                                  <th className="py-1 text-right">Qté commandée</th>
                                  <th className="py-1 text-right">Total HT</th>
                                  <th className="py-1 text-right">Délai</th>
                                  <th className="py-1 text-left">Dispo</th>
                                  <th className="py-1 text-right">Note</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(n.offres ?? []).map((o) => (
                                  <tr key={o.idFournisseur} className="border-t border-border/60">
                                    <td className="py-1.5 font-mono text-xs">{o.idFournisseur}</td>
                                    <td className="py-1.5 text-right tabular-nums">{formatEuro(o.prixUnitaireHt)}</td>
                                    <td className="py-1.5 text-right tabular-nums">
                                      {formatNombre(o.quantiteCommandee)}
                                      {o.avertissementQuantiteMin && (
                                        <Badge variant="warning" className="ml-1">min {o.quantiteMin}</Badge>
                                      )}
                                    </td>
                                    <td className="py-1.5 text-right tabular-nums">{formatEuro(o.prixTotalHt)}</td>
                                    <td className="py-1.5 text-right tabular-nums">{o.delaiLivraisonJours} j</td>
                                    <td className="py-1.5 text-xs">{o.disponibilite}</td>
                                    <td className="py-1.5 text-right tabular-nums">{o.note.toFixed(1)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        {n.offreRetenue && (
                          <p className="text-xs text-muted-foreground">
                            Offre retenue : <span className="font-mono text-foreground">{n.offreRetenue.idFournisseur}</span>{' '}
                            ({formatEuro(n.offreRetenue.prixTotalHt)}, note {n.offreRetenue.note.toFixed(1)})
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {resultat.recommandation && (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-4">
                  <p className="text-sm font-semibold">Recommandation proposée (soumise à validation)</p>
                  <p className="mt-1 text-sm">{resultat.recommandation.justification}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                    <Badge variant="outline">{resultat.recommandation.nature}</Badge>
                    <Badge variant="outline">≈ {formatEuro(resultat.recommandation.coutTotalEuros)}</Badge>
                    <Badge variant="outline">{resultat.recommandation.delaiJours} j</Badge>
                    <Badge variant="outline">statut : {resultat.recommandation.statut}</Badge>
                  </div>
                </div>
              )}

              {resultat.calculs.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Calculs
                  </p>
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {resultat.calculs.map((c, i) => (
                      <li key={i} className="flex gap-2">
                        <Package className="mt-0.5 size-3 shrink-0" /> {c}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Sources
                </p>
                <SourcesBloc sources={resultat.sources} />
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
