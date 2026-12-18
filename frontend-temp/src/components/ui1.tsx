import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react'
import { Badge, Card, CardContent, CardHeader, CardTitle, Separator } from './ui/core'
import { cn, formatDate, formatEuro, formatNombre } from '@/lib/utils'
import type { Grandeur, Source } from '@/lib/api'

/** Valeur d'une grandeur : un nombre, ou le motif de non-calculabilité. */
export function GrandeurValeur({
  g,
  format = 'nombre',
  suffixe = '',
}: {
  g: Grandeur | undefined | null
  format?: 'nombre' | 'euro' | 'jours'
  suffixe?: string
}) {
  if (!g) return <span className="text-muted-foreground">—</span>
  if (!g.calculable) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title={g.motif}>
        <Info className="size-3.5" />
        non calculable
      </span>
    )
  }
  const texte =
    format === 'euro'
      ? formatEuro(g.valeur)
      : format === 'jours'
        ? `${formatNombre(g.valeur, 1)} j`
        : formatNombre(g.valeur, 0)
  return (
    <span>
      {texte}
      {suffixe}
    </span>
  )
}

/** Pastille de résultat de cascade. */
export function BadgeResultat({ resultat }: { resultat: string }) {
  const map: Record<string, { variant: 'success' | 'warning' | 'destructive' | 'secondary'; label: string }> = {
    couvert: { variant: 'success', label: 'Couvert' },
    couvert_partiellement: { variant: 'warning', label: 'Partiellement couvert' },
    non_couvert: { variant: 'destructive', label: 'Non couvert' },
    non_evaluable: { variant: 'secondary', label: 'Non évaluable' },
  }
  const m = map[resultat] ?? { variant: 'secondary' as const, label: resultat }
  return <Badge variant={m.variant}>{m.label}</Badge>
}

export function BadgeGravite({ gravite }: { gravite: string }) {
  if (gravite === 'BLOQUANT') {
    return (
      <Badge variant="destructive">
        <XCircle /> Bloquant
      </Badge>
    )
  }
  if (gravite === 'REJET') {
    return (
      <Badge variant="warning">
        <AlertTriangle /> Rejet
      </Badge>
    )
  }
  return (
    <Badge variant="secondary">
      <Info /> Avertissement
    </Badge>
  )
}

export function BadgeCriticite({ criticite }: { criticite: string }) {
  if (criticite === 'critique') return <Badge variant="destructive">Critique</Badge>
  if (criticite === 'eleve') return <Badge variant="warning">Élevé</Badge>
  return <Badge variant="secondary">Modéré</Badge>
}

/** Bloc « sources » : fichiers et lignes d'où vient le chiffre. */
export function SourcesBloc({ sources, compact = false }: { sources: Source[]; compact?: boolean }) {
  if (!sources || sources.length === 0) return null
  const utiles = sources.filter((s) => s.lignes.length > 0)
  if (utiles.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Aucune ligne source citée pour ce calcul.
      </p>
    )
  }
  const affichees = compact ? utiles.slice(0, 2) : utiles
  return (
    <div className="flex flex-wrap gap-1.5">
      {affichees.map((s, i) => (
        <Badge key={i} variant="outline" className="font-mono text-[11px]">
          {s.fichier} : {s.lignes.slice(0, 4).join(', ')}
          {s.lignes.length > 4 ? ` +${s.lignes.length - 4}` : ''}
        </Badge>
      ))}
    </div>
  )
}

/** Bandeau d'état vide ou d'erreur. */
export function EtatVide({
  titre,
  message,
  erreur = false,
}: {
  titre: string
  message?: string
  erreur?: boolean
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-8 text-center',
        erreur ? 'border-destructive/40 bg-destructive/5' : 'border-border bg-muted/30'
      )}
    >
      {erreur ? (
        <XCircle className="size-6 text-destructive" />
      ) : (
        <CheckCircle2 className="size-6 text-muted-foreground" />
      )}
      <p className={cn('text-sm font-medium', erreur && 'text-destructive')}>{titre}</p>
      {message && <p className="max-w-md text-xs text-muted-foreground">{message}</p>}
    </div>
  )
}

/** Squelette de chargement. */
export function Chargement({ lignes = 3 }: { lignes?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: lignes }).map((_, i) => (
        <div key={i} className="h-10 animate-pulse rounded-md bg-muted" />
      ))}
    </div>
  )
}

/** KPI simple : grand chiffre + libellé + note. */
export function Kpi({
  libelle,
  valeur,
  note,
  accent,
}: {
  libelle: string
  valeur: string
  note?: string
  accent?: 'primary' | 'success' | 'warning' | 'destructive'
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{libelle}</p>
        <p
          className={cn(
            'mt-1 text-2xl font-semibold tabular-nums',
            accent === 'primary' && 'text-primary',
            accent === 'success' && 'text-success',
            accent === 'warning' && 'text-warning-foreground dark:text-warning',
            accent === 'destructive' && 'text-destructive'
          )}
        >
          {valeur}
        </p>
        {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  )
}

/** Bandeau de fraîcheur des données (règle 4 : toujours la date). */
export function BandeauDate({ date }: { date: string | null | undefined }) {
  if (!date) return null
  return (
    <div className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground">
      Données au <span className="font-medium text-foreground">{formatDate(date)}</span>
    </div>
  )
}

/** Petit hook : charge une ressource avec état de chargement et d'erreur. */
export function useAsync<T>(charge: () => Promise<T>, deps: unknown[] = []) {
  const [etat, setEtat] = useState<{ data: T | null; erreur: string | null; chargement: boolean }>({
    data: null,
    erreur: null,
    chargement: true,
  })
  useEffect(() => {
    let actif = true
    setEtat((e) => ({ ...e, chargement: true, erreur: null }))
    charge()
      .then((data) => {
        if (actif) setEtat({ data, erreur: null, chargement: false })
      })
      .catch((e: unknown) => {
        if (actif) {
          setEtat({
            data: null,
            erreur: e instanceof Error ? e.message : String(e),
            chargement: false,
          })
        }
      })
    return () => {
      actif = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  const recharger = () => {
    setEtat((e) => ({ ...e, chargement: true, erreur: null }))
    charge()
      .then((data) => setEtat({ data, erreur: null, chargement: false }))
      .catch((e: unknown) =>
        setEtat({ data: null, erreur: e instanceof Error ? e.message : String(e), chargement: false })
      )
  }
  return { ...etat, recharger }
}

/** Carte titre générique de section. */
export function SectionTitre({
  titre,
  description,
  action,
}: {
  titre: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{titre}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export { CardHeader, CardTitle, CardContent, Separator }
