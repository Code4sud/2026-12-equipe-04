import { useMemo, useState } from 'react'
import { AlertTriangle, Filter, RefreshCw } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/core'
import { Select } from '@/components/ui/select'
import { api } from '@/lib/api'
import { formatNombre } from '@/lib/utils'
import {
  BadgeCriticite,
  BandeauDate,
  Chargement,
  EtatVide,
  GrandeurValeur,
  SectionTitre,
  useAsync,
} from '@/components/ui1'

export default function Alertes() {
  const { data, erreur, chargement, recharger } = useAsync(() => api.alertes(), [])
  const [criticite, setCriticite] = useState('toutes')
  const [texte, setTexte] = useState('')

  const alertes = useMemo(() => {
    const toutes = data?.alertes ?? []
    return toutes.filter((a) => {
      if (criticite !== 'toutes' && a.criticite !== criticite) return false
      if (texte.trim()) {
        const q = texte.toLowerCase()
        if (!a.idPiece.toLowerCase().includes(q) && !a.designation.toLowerCase().includes(q)) return false
      }
      return true
    })
  }, [data, criticite, texte])

  const compte = (c: string) => data?.alertes.filter((a) => a.criticite === c).length ?? 0

  return (
    <div className="space-y-5">
      <SectionTitre
        titre="Alertes de rupture"
        description="Références dont la couverture de stock ne couvre pas le délai de réapprovisionnement."
        action={
          <div className="flex items-center gap-2">
            <BandeauDate date={data?.dateDonnees} />
            <Button variant="outline" size="sm" onClick={recharger}>
              <RefreshCw /> Actualiser
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground">Total</p>
            <p className="text-2xl font-semibold tabular-nums">{formatNombre(data?.alertes.length ?? 0)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground">Critiques</p>
            <p className="text-2xl font-semibold tabular-nums text-destructive">{formatNombre(compte('critique'))}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground">Élevées</p>
            <p className="text-2xl font-semibold tabular-nums text-warning-foreground dark:text-warning">
              {formatNombre(compte('eleve'))}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
            <p className="text-xs text-muted-foreground">Modérées</p>
            <p className="text-2xl font-semibold tabular-nums text-muted-foreground">{formatNombre(compte('modere'))}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="size-4" /> Liste des alertes
              </CardTitle>
              <CardDescription>
                {formatNombre(alertes.length)} alerte(s) affichée(s) sur {formatNombre(data?.alertes.length ?? 0)}.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Filter className="size-4 text-muted-foreground" />
              <Select value={criticite} onChange={(e) => setCriticite(e.target.value)} className="w-40">
                <option value="toutes">Toutes les criticités</option>
                <option value="critique">Critiques</option>
                <option value="eleve">Élevées</option>
                <option value="modere">Modérées</option>
              </Select>
              <Input
                placeholder="Référence ou désignation"
                value={texte}
                onChange={(e) => setTexte(e.target.value)}
                className="w-52"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {chargement ? (
            <Chargement lignes={5} />
          ) : erreur ? (
            <EtatVide titre="Alertes indisponibles" message={erreur} erreur />
          ) : alertes.length === 0 ? (
            <EtatVide titre="Aucune alerte" message="Toutes les références sont couvertes sur le périmètre filtré." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Magasin</TableHead>
                  <TableHead>Référence</TableHead>
                  <TableHead>Criticité</TableHead>
                  <TableHead className="text-right">Couverture</TableHead>
                  <TableHead className="text-right">Délai réappro</TableHead>
                  <TableHead className="text-right">Écart seuil</TableHead>
                  <TableHead>Action suggérée</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {alertes.slice(0, 200).map((a) => (
                  <TableRow key={`${a.idMagasin}-${a.idPiece}`}>
                    <TableCell className="font-mono text-xs">{a.idMagasin}</TableCell>
                    <TableCell>
                      <p className="font-mono text-xs font-medium">{a.idPiece}</p>
                      <p className="max-w-[260px] truncate text-xs text-muted-foreground">{a.designation}</p>
                    </TableCell>
                    <TableCell>
                      <BadgeCriticite criticite={a.criticite} />
                    </TableCell>
                    <TableCell className="text-right">
                      <GrandeurValeur g={a.couvertureJours} format="jours" />
                    </TableCell>
                    <TableCell className="text-right">
                      <GrandeurValeur g={a.delaiReapproJours} format="jours" />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {a.ecartAuSeuil === null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <Badge variant={a.ecartAuSeuil < 0 ? 'destructive' : 'secondary'}>
                          {a.ecartAuSeuil > 0 ? '+' : ''}
                          {a.ecartAuSeuil}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[280px] text-xs">{a.actionSuggeree}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
