import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  PencilLine,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react'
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from '@/components/ui/core'
import { api, type EtatValidation } from '@/lib/api'
import { formatDate, formatNombre } from '@/lib/utils'
import { BadgeGravite, Chargement, EtatVide, Kpi, SectionTitre, useAsync } from '@/components/ui1'

interface Brouillon {
  fichier: string
  ligne: number
  champ: string
  valeur: string
  motif: string
}

export default function Validation() {
  const { data, erreur, chargement, recharger } = useAsync<EtatValidation>(() => api.validation(), [])
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null)
  const [enCours, setEnCours] = useState(false)
  const [message, setMessage] = useState<{ type: 'ok' | 'erreur'; texte: string } | null>(null)

  const resume = data?.rapport.resume
  const corrigees = data?.corrections ?? []

  function ouvrirCorrection(fichier: string, ligne: number, champ: string, valeur: string) {
    setMessage(null)
    setBrouillon({ fichier, ligne, champ, valeur, motif: '' })
  }

  async function enregistrer() {
    if (!brouillon || !brouillon.motif.trim() || !brouillon.valeur.trim()) return
    setEnCours(true)
    setMessage(null)
    try {
      const r = await api.corriger({
        fichier: brouillon.fichier,
        ligne: brouillon.ligne,
        champ: brouillon.champ,
        nouvelleValeur: brouillon.valeur.trim(),
        motif: brouillon.motif.trim(),
        auteur: 'console',
      })
      setMessage({
        type: 'ok',
        texte: `Correction enregistrée : ${r.correction.ancienneValeur} → ${r.correction.nouvelleValeur}. Le lot corrigé est revalidé.`,
      })
      setBrouillon(null)
      recharger()
    } catch (e) {
      setMessage({ type: 'erreur', texte: e instanceof Error ? e.message : String(e) })
    } finally {
      setEnCours(false)
    }
  }

  async function retirer(id: string) {
    setEnCours(true)
    setMessage(null)
    try {
      await api.retirerCorrection(id)
      recharger()
    } catch (e) {
      setMessage({ type: 'erreur', texte: e instanceof Error ? e.message : String(e) })
    } finally {
      setEnCours(false)
    }
  }

  async function reinjecter() {
    setEnCours(true)
    setMessage(null)
    try {
      const r = await api.reinjecter()
      setMessage({
        type: 'ok',
        texte: `Lot réinjecté${r.corrige ? ' (corrigé)' : ''} : ${String(r.resume.stocks ?? '')} stocks, ${String(r.resume.mouvements ?? '')} mouvements, ${String(r.resume.pieces ?? '')} pièces.`,
      })
      recharger()
    } catch (e) {
      setMessage({ type: 'erreur', texte: e instanceof Error ? e.message : String(e) })
    } finally {
      setEnCours(false)
    }
  }

  const bloque = (resume?.bloquants ?? 0) > 0

  return (
    <div className="space-y-5">
      <SectionTitre
        titre="Validation des données"
        description="Le contrôle appliqué au dépôt CSV avant import. Les lignes rejetées peuvent être corrigées : elles partent dans un lot corrigé, revalidé, puis réinjecté en base."
        action={
          <Button variant="outline" size="sm" onClick={recharger} disabled={enCours}>
            <RefreshCw /> Actualiser
          </Button>
        }
      />

      {chargement && !data ? (
        <Chargement lignes={4} />
      ) : erreur ? (
        <EtatVide titre="Validation indisponible" message={erreur} erreur />
      ) : data && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi
              libelle="Bloquants"
              valeur={formatNombre(resume?.bloquants ?? 0)}
              note="refusent le lot entier"
              accent={(resume?.bloquants ?? 0) > 0 ? 'destructive' : 'success'}
            />
            <Kpi
              libelle="Lignes rejetées"
              valeur={formatNombre(resume?.rejets ?? 0)}
              note="mises en quarantaine"
              accent={(resume?.rejets ?? 0) > 0 ? 'warning' : 'success'}
            />
            <Kpi
              libelle="Avertissements"
              valeur={formatNombre(resume?.avertissements ?? 0)}
              note="importés et signalés"
            />
            <Kpi
              libelle="Corrections"
              valeur={formatNombre(corrigees.length)}
              note={data.lotApplique ? 'lot corrigé actif' : 'aucun lot corrigé'}
              accent={data.lotApplique ? 'primary' : undefined}
            />
          </div>

          {message && (
            <div
              className={
                message.type === 'ok'
                  ? 'flex items-start gap-2 rounded-lg border border-success/30 bg-success/5 p-3 text-sm'
                  : 'flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive'
              }
            >
              {message.type === 'ok' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 size-4 shrink-0" />}
              <span>{message.texte}</span>
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="size-4" /> État du dépôt
              </CardTitle>
              <CardDescription>
                Contrôle du {formatDate(data.rapport.date)} ·{' '}
                {data.lotApplique ? 'le lot corrigé est celui qui serait importé' : 'le dépôt source est évalué tel quel'}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fichier</TableHead>
                    <TableHead>Présent</TableHead>
                    <TableHead className="text-right">Lignes</TableHead>
                    <TableHead className="text-right">Octets</TableHead>
                    <TableHead>Colonnes manquantes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rapport.fichiers.map((f) => (
                    <TableRow key={f.fichier}>
                      <TableCell className="font-mono text-xs">{f.fichier}</TableCell>
                      <TableCell>
                        {f.present ? (
                          <Badge variant="success">oui</Badge>
                        ) : (
                          <Badge variant="destructive">absent</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatNombre(f.lignesDonnees)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatNombre(f.octets)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {f.colonnesManquantes.length > 0 ? f.colonnesManquantes.join(', ') : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="size-4 text-warning-foreground dark:text-warning" /> Lignes rejetées et corrigeables
              </CardTitle>
              <CardDescription>
                Une ligne rejetée part en quarantaine ; corrigez-la pour la ramener dans le lot.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.lignesInvalides.length === 0 ? (
                <EtatVide titre="Aucune ligne rejetée" message="Toutes les lignes passent le contrôle de type et de patron." />
              ) : (
                data.lignesInvalides.map((l) => (
                  <div key={`${l.fichier}-${l.ligne}`} className="rounded-lg border border-border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium">
                        <span className="font-mono">{l.fichier}</span> : ligne{' '}
                        <span className="font-mono">{l.ligne}</span>
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {l.problemes.map((p, i) => (
                          <Badge key={i} variant="warning">
                            {p.regle} · {p.champ ?? '—'}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    {l.problemes.map((p, i) => (
                      <p key={i} className="mt-1 text-xs text-muted-foreground">
                        {p.message}
                      </p>
                    ))}
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {Object.entries(l.valeurs).map(([k, v]) => (
                        <span
                          key={k}
                          className={
                            l.colonnes.includes(k)
                              ? 'rounded bg-destructive/10 px-1.5 py-0.5 font-mono text-[11px] text-destructive'
                              : 'rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground'
                          }
                        >
                          {k}={v || '∅'}
                        </span>
                      ))}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => ouvrirCorrection(l.fichier, l.ligne, l.colonnes[0] ?? 'id_piece', l.valeurs[l.colonnes[0] ?? 'id_piece'] ?? '')}
                      >
                        <PencilLine /> Corriger
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {brouillon && (
            <Card className="border-primary/40">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <PencilLine className="size-4" /> Corriger {brouillon.fichier} ligne {brouillon.ligne}
                </CardTitle>
                <CardDescription>
                  La valeur d'origine est relue dans le fichier source : le journal ne s'applique pas si elle a changé.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="champ">Colonne</Label>
                    <Input id="champ" value={brouillon.champ} onChange={(e) => setBrouillon({ ...brouillon, champ: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="valeur">Nouvelle valeur</Label>
                    <Input id="valeur" value={brouillon.valeur} onChange={(e) => setBrouillon({ ...brouillon, valeur: e.target.value })} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="motif">Motif de la correction</Label>
                  <Textarea
                    id="motif"
                    placeholder="ex. référence tronquée à six chiffres, retour à la référence existante"
                    value={brouillon.motif}
                    onChange={(e) => setBrouillon({ ...brouillon, motif: e.target.value })}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => void enregistrer()} disabled={enCours || !brouillon.motif.trim() || !brouillon.valeur.trim()}>
                    Enregistrer la correction
                  </Button>
                  <Button variant="ghost" onClick={() => setBrouillon(null)}>
                    Annuler
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Journal des corrections</CardTitle>
              <CardDescription>{formatNombre(corrigees.length)} correction(s) consignée(s).</CardDescription>
            </CardHeader>
            <CardContent>
              {corrigees.length === 0 ? (
                <EtatVide titre="Aucune correction" message="Le dépôt est importé tel quel." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fichier</TableHead>
                      <TableHead className="text-right">Ligne</TableHead>
                      <TableHead>Colonne</TableHead>
                      <TableHead>Avant</TableHead>
                      <TableHead>Après</TableHead>
                      <TableHead>Règle</TableHead>
                      <TableHead>Motif</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {corrigees.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-mono text-xs">{c.fichier}</TableCell>
                        <TableCell className="text-right tabular-nums">{c.ligne}</TableCell>
                        <TableCell className="font-mono text-xs">{c.champ}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">{c.ancienneValeur ?? '—'}</TableCell>
                        <TableCell className="font-mono text-xs font-medium">{c.nouvelleValeur ?? '—'}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{c.regle}</Badge>
                        </TableCell>
                        <TableCell className="max-w-[220px] truncate text-xs">{c.motif}</TableCell>
                        <TableCell>
                          <Button size="icon" variant="ghost" onClick={() => void retirer(c.id)} disabled={enCours}>
                            <Trash2 />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Separator />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="size-4" /> Réinjection
              </CardTitle>
              <CardDescription>
                Revalide le lot (corrigé s'il existe) et l'importe en base. Refusé s'il reste un bloquant.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <Button onClick={() => void reinjecter()} disabled={enCours || bloque}>
                <Upload /> {data.lotApplique ? 'Réinjecter le lot corrigé' : 'Réinjecter le lot'}
              </Button>
              {bloque && (
                <Badge variant="destructive">
                  <XCircle /> {formatNombre(resume?.bloquants ?? 0)} bloquant(s) à traiter d'abord
                </Badge>
              )}
              {data.lotApplique && (
                <Badge variant="success">
                  <CheckCircle2 /> lot corrigé prêt
                </Badge>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="size-4" /> Avertissements
              </CardTitle>
              <CardDescription>
                Signalés mais importés tels quels, plafonnés à 50 par nature pour rester lisibles.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fichier</TableHead>
                    <TableHead className="text-right">Ligne</TableHead>
                    <TableHead>Règle</TableHead>
                    <TableHead>Champ</TableHead>
                    <TableHead>Message</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rapport.constats
                    .filter((c) => c.gravite === 'AVERTISSEMENT')
                    .slice(0, 60)
                    .map((c, i) => (
                      <TableRow key={i}>
                        <TableCell className="font-mono text-xs">{c.fichier}</TableCell>
                        <TableCell className="text-right tabular-nums">{c.ligne ?? '—'}</TableCell>
                        <TableCell>
                          <Badge variant="secondary">{c.regle}</Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{c.champ ?? '—'}</TableCell>
                        <TableCell className="max-w-[420px] truncate text-xs text-muted-foreground">{c.message}</TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {data.rapport.constats.filter((c) => c.gravite === 'BLOQUANT').length > 0 && (
            <Card className="border-destructive/40">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-destructive">
                  <XCircle className="size-4" /> Bloquants
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {data.rapport.constats
                  .filter((c) => c.gravite === 'BLOQUANT')
                  .map((c, i) => (
                    <div key={i} className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
                      <BadgeGravite gravite={c.gravite} />{' '}
                      <span className="font-mono text-xs">
                        {c.fichier}:{c.ligne ?? '—'}
                      </span>{' '}
                      <span className="text-xs">{c.regle} · {c.champ ?? '—'}</span>
                      <p className="mt-1 text-xs text-muted-foreground">{c.message}</p>
                    </div>
                  ))}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
