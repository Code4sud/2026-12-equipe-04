import {
  AlertTriangle,
  Boxes,
  Building2,
  FileSearch,
  PackageSearch,
  TrendingDown,
  Truck,
} from 'lucide-react'
import {
  Badge,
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
import { api, type Health } from '@/lib/api'
import { formatDate, formatEuro, formatNombre } from '@/lib/utils'
import { Chargement, EtatVide, Kpi, SectionTitre, useAsync } from '@/components/ui1'

export default function Synthese({ sante }: { sante: Health }) {
  const alertes = useAsync(() => api.alertes(), [])
  const dormants = useAsync(() => api.dormants(12), [])
  const validation = useAsync(() => api.validation(), [])
  const referentiel = useAsync(() => api.referentiel(), [])
  const qualite = useAsync(() => api.qualite(), [])

  const nbCritiques = alertes.data?.alertes.filter((a) => a.criticite === 'critique').length ?? 0
  const nbElevees = alertes.data?.alertes.filter((a) => a.criticite === 'eleve').length ?? 0
  const rejets = validation.data?.rapport.resume.rejets ?? 0
  const bloquants = validation.data?.rapport.resume.bloquants ?? 0
  const avertissements = validation.data?.rapport.resume.avertissements ?? 0

  return (
    <div className="space-y-6">
      <SectionTitre
        titre="Synthèse"
        description={`Vue d'ensemble de l'état du stock mutualisé au ${formatDate(sante.dateDonnees)}.`}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi
          libelle="Magasins"
          valeur={formatNombre(sante.magasins)}
          note="points de stock du référentiel"
        />
        <Kpi
          libelle="Références"
          valeur={formatNombre(sante.pieces)}
          note={`${formatNombre(sante.stocks)} lignes de stock`}
        />
        <Kpi
          libelle="Mouvements"
          valeur={formatNombre(sante.mouvements)}
          note={`dernier mouvement : ${formatDate(sante.derniereDateMouvement)}`}
        />
        <Kpi
          libelle="Fournisseurs"
          valeur={formatNombre(sante.fournisseurs)}
          note="niveau 3 de la cascade"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-destructive" /> Alertes de rupture
            </CardTitle>
            <CardDescription>Références sous leur seuil minimum, tous magasins confondus.</CardDescription>
          </CardHeader>
          <CardContent>
            {alertes.chargement ? (
              <Chargement lignes={2} />
            ) : alertes.erreur ? (
              <EtatVide titre="Alertes indisponibles" message={alertes.erreur} erreur />
            ) : (
              <div className="space-y-3">
                <div className="flex items-baseline gap-3">
                  <p className="text-3xl font-semibold tabular-nums text-destructive">
                    {formatNombre(alertes.data?.alertes.length ?? 0)}
                  </p>
                  <span className="text-sm text-muted-foreground">alertes</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="destructive">{formatNombre(nbCritiques)} critiques</Badge>
                  <Badge variant="warning">{formatNombre(nbElevees)} élevées</Badge>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingDown className="size-4 text-warning-foreground dark:text-warning" /> Stocks dormants
            </CardTitle>
            <CardDescription>Valeur immobilisée sans sortie depuis 12 mois.</CardDescription>
          </CardHeader>
          <CardContent>
            {dormants.chargement ? (
              <Chargement lignes={2} />
            ) : dormants.erreur ? (
              <EtatVide titre="Dormants indisponibles" message={dormants.erreur} erreur />
            ) : (
              <div className="space-y-3">
                <p className="text-3xl font-semibold tabular-nums text-warning-foreground dark:text-warning">
                  {formatEuro(dormants.data?.valeurTotaleImmobilisee)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {formatNombre(dormants.data?.dormants.length ?? 0)} lignes de stock concernées
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSearch className="size-4" /> Qualité des données
            </CardTitle>
            <CardDescription>Contrôle du dépôt CSV avant import.</CardDescription>
          </CardHeader>
          <CardContent>
            {validation.chargement ? (
              <Chargement lignes={2} />
            ) : validation.erreur ? (
              <EtatVide titre="Validation indisponible" message={validation.erreur} erreur />
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={bloquants > 0 ? 'destructive' : 'secondary'}>
                    {formatNombre(bloquants)} bloquant{bloquants > 1 ? 's' : ''}
                  </Badge>
                  <Badge variant={rejets > 0 ? 'warning' : 'secondary'}>
                    {formatNombre(rejets)} rejet{rejets > 1 ? 's' : ''}
                  </Badge>
                  <Badge variant="secondary">{formatNombre(avertissements)} avertissements</Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {validation.data?.lotApplique
                    ? 'Un lot corrigé est prêt à être réinjecté.'
                    : 'Aucune correction en attente en dehors des rejets visibles.'}
                </p>
                <p className="text-xs text-muted-foreground">
                  Rapport qualité de l'import : {formatNombre(qualite.data?.anomalies.length ?? 0)} anomalies.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="size-4" /> Magasins
            </CardTitle>
            <CardDescription>Référentiel des points de stock et coûts de transfert.</CardDescription>
          </CardHeader>
          <CardContent>
            {referentiel.chargement ? (
              <Chargement lignes={3} />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Magasin</TableHead>
                    <TableHead>Zone</TableHead>
                    <TableHead className="text-right">Délai transfert</TableHead>
                    <TableHead className="text-right">Coût expédition</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(referentiel.data?.magasins ?? []).map((m) => (
                    <TableRow key={m.idMagasin}>
                      <TableCell className="font-mono text-xs font-medium">{m.idMagasin}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{m.zoneAnon ?? '—'}</Badge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{m.delaiTransfertJours} j</TableCell>
                      <TableCell className="text-right tabular-nums">{formatEuro(m.coutExpedition)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PackageSearch className="size-4" /> Fichiers traités à l'import
            </CardTitle>
            <CardDescription>Lignes lues et lignes parties en quarantaine.</CardDescription>
          </CardHeader>
          <CardContent>
            {qualite.chargement ? (
              <Chargement lignes={3} />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fichier</TableHead>
                    <TableHead className="text-right">Lues</TableHead>
                    <TableHead className="text-right">Quarantaine</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(qualite.data?.fichiersTraites ?? []).map((f) => (
                    <TableRow key={f.fichier}>
                      <TableCell className="font-mono text-xs">{f.fichier}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatNombre(f.lignesLues)}</TableCell>
                      <TableCell
                        className={
                          f.lignesQuarantaine > 0
                            ? 'text-right tabular-nums font-medium text-destructive'
                            : 'text-right tabular-nums text-muted-foreground'
                        }
                      >
                        {formatNombre(f.lignesQuarantaine)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Truck className="size-4" /> Règles du projet
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm text-muted-foreground md:grid-cols-3">
          <p>
            <strong className="text-foreground">Aucun chiffre inventé.</strong> Chaque valeur affichée
            vient de l'API et porte sa date de données.
          </p>
          <p>
            <strong className="text-foreground">Le front ne calcule rien.</strong> Les formules vivent
            côté backend, dans des fonctions pures testées.
          </p>
          <p>
            <strong className="text-foreground">Décision humaine.</strong> Aucune recommandation
            n'est exécutée sans validation.
          </p>
        </CardContent>
      </Card>

      <Boxes className="hidden" />
    </div>
  )
}
