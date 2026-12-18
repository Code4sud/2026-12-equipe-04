import { useState } from 'react'
import { Moon, RefreshCw, TrendingDown } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/core'
import { Select } from '@/components/ui/select'
import { api } from '@/lib/api'
import { formatDate, formatEuro, formatNombre } from '@/lib/utils'
import { BandeauDate, Chargement, EtatVide, Kpi, SectionTitre, useAsync } from '@/components/ui1'

export default function Dormants() {
  const [seuil, setSeuil] = useState(12)
  const { data, erreur, chargement, recharger } = useAsync(() => api.dormants(seuil), [seuil])

  const dormants = data?.dormants ?? []
  const top = dormants.slice(0, 5)

  return (
    <div className="space-y-5">
      <SectionTitre
        titre="Stocks dormants"
        description="Valeur immobilisée dans les références sans sortie depuis plus de 12 mois : une piste de redistribution ou de déstockage."
        action={
          <div className="flex items-center gap-2">
            <BandeauDate date={data?.dateDonnees} />
            <Select
              value={String(seuil)}
              onChange={(e) => setSeuil(Number(e.target.value))}
              className="w-44"
            >
              <option value="6">Seuil 6 mois</option>
              <option value="12">Seuil 12 mois</option>
              <option value="18">Seuil 18 mois</option>
              <option value="24">Seuil 24 mois</option>
            </Select>
            <Button variant="outline" size="sm" onClick={recharger}>
              <RefreshCw /> Actualiser
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Kpi
          libelle="Valeur immobilisée"
          valeur={formatEuro(data?.valeurTotaleImmobilisee)}
          note={`sur ${formatNombre(dormants.length)} lignes de stock`}
          accent="warning"
        />
        <Kpi
          libelle="Références concernées"
          valeur={formatNombre(new Set(dormants.map((d) => d.idPiece)).size)}
          note="identifiants distincts"
        />
        <Kpi
          libelle="Magasins touchés"
          valeur={formatNombre(new Set(dormants.map((d) => d.idMagasin)).size)}
          note="points de stock avec du dormant"
        />
      </div>

      {top.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingDown className="size-4" /> Top 5 de la valeur immobilisée
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {top.map((d) => {
                const max = top[0]!.valeurImmobilisee || 1
                return (
                  <div key={`${d.idMagasin}-${d.idPiece}`}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                      <span className="truncate">
                        <span className="font-mono text-xs text-muted-foreground">{d.idMagasin}</span>{' '}
                        <span className="font-mono text-xs">{d.idPiece}</span>{' '}
                        <span className="text-muted-foreground">{d.designation}</span>
                      </span>
                      <span className="shrink-0 font-medium tabular-nums">{formatEuro(d.valeurImmobilisee)}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-warning"
                        style={{ width: `${Math.max(4, (d.valeurImmobilisee / max) * 100)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Moon className="size-4" /> Détail des stocks dormants
          </CardTitle>
          <CardDescription>
            {formatNombre(dormants.length)} lignes au seuil de {data?.seuilMois ?? seuil} mois.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {chargement ? (
            <Chargement lignes={5} />
          ) : erreur ? (
            <EtatVide titre="Dormants indisponibles" message={erreur} erreur />
          ) : dormants.length === 0 ? (
            <EtatVide titre="Aucun stock dormant" message="Aucune référence ne dépasse le seuil choisi." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Magasin</TableHead>
                  <TableHead>Référence</TableHead>
                  <TableHead>Désignation</TableHead>
                  <TableHead>Catégorie</TableHead>
                  <TableHead className="text-right">Quantité</TableHead>
                  <TableHead className="text-right">PMP</TableHead>
                  <TableHead className="text-right">Valeur immobilisée</TableHead>
                  <TableHead>Dernière sortie</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dormants.slice(0, 200).map((d) => (
                  <TableRow key={`${d.idMagasin}-${d.idPiece}`}>
                    <TableCell className="font-mono text-xs">{d.idMagasin}</TableCell>
                    <TableCell className="font-mono text-xs">{d.idPiece}</TableCell>
                    <TableCell className="max-w-[260px] truncate text-xs">{d.designation}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{d.categorie}</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatNombre(d.quantite)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatEuro(d.pmpEuro)}</TableCell>
                    <TableCell className="text-right tabular-nums font-medium">
                      {formatEuro(d.valeurImmobilisee)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {d.derniereSortie ? (
                        formatDate(d.derniereSortie)
                      ) : (
                        <Badge variant="warning">jamais sorti</Badge>
                      )}
                    </TableCell>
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
