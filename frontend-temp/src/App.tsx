import { useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Database,
  GitBranch,
  Moon,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Badge, Separator } from '@/components/ui/core'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, type Health } from '@/lib/api'
import { formatDate, formatNombre } from '@/lib/utils'
import { Chargement, EtatVide, useAsync } from '@/components/ui1'
import Synthese from '@/screens/Synthese'
import Cascade from '@/screens/Cascade'
import Alertes from '@/screens/Alertes'
import Dormants from '@/screens/Dormants'
import Validation from '@/screens/Validation'

export default function App() {
  const [onglet, setOnglet] = useState('synthese')
  const sante = useAsync<Health>(() => api.health(), [])

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 border-b border-border bg-card/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <div className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Database className="size-5" />
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-tight tracking-tight">STOCK-IA</h1>
              <p className="text-xs text-muted-foreground">
                Approvisionnement mutualisé · pièces auto &amp; moto
              </p>
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {sante.data && (
              <>
                <Badge variant="outline">
                  <Activity className="size-3" />
                  source : {sante.data.source}
                </Badge>
                <Badge variant="outline">données au {formatDate(sante.data.dateDonnees)}</Badge>
                <Badge variant={sante.data.ia.llmConfigure ? 'success' : 'secondary'}>
                  <Sparkles className="size-3" />
                  {sante.data.ia.llmConfigure ? 'IA Oreus' : 'réformulation locale'}
                </Badge>
              </>
            )}
            {sante.erreur && <Badge variant="destructive">API injoignable</Badge>}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 py-6">
        {sante.chargement && !sante.data ? (
          <Chargement lignes={4} />
        ) : sante.erreur ? (
          <EtatVide
            titre="Impossible de joindre l'API"
            message={`${sante.erreur}. Vérifiez que l'ingress (localhost:8080) et l'API tournent.`}
            erreur
          />
        ) : (
          <Tabs value={onglet} onValueChange={setOnglet}>
            <TabsList className="flex-wrap">
              <TabsTrigger value="synthese">
                <Activity /> Synthèse
              </TabsTrigger>
              <TabsTrigger value="cascade">
                <GitBranch /> Cascade
              </TabsTrigger>
              <TabsTrigger value="alertes">
                <AlertTriangle /> Alertes
              </TabsTrigger>
              <TabsTrigger value="dormants">
                <Moon /> Dormants
              </TabsTrigger>
              <TabsTrigger value="validation">
                <ShieldCheck /> Validation des données
              </TabsTrigger>
            </TabsList>

            <TabsContent value="synthese">
              <Synthese sante={sante.data!} />
            </TabsContent>
            <TabsContent value="cascade">
              <Cascade />
            </TabsContent>
            <TabsContent value="alertes">
              <Alertes />
            </TabsContent>
            <TabsContent value="dormants">
              <Dormants />
            </TabsContent>
            <TabsContent value="validation">
              <Validation />
            </TabsContent>
          </Tabs>
        )}

        <Separator className="my-8" />
        <footer className="flex flex-wrap items-center justify-between gap-2 pb-6 text-xs text-muted-foreground">
          <span>
            STOCK-IA · frontend temporaire de démonstration · aucune décision n'est exécutée sans
            validation humaine.
          </span>
          {sante.data && (
            <span className="font-mono">
              {formatNombre(sante.data.stocks)} stocks · {formatNombre(sante.data.mouvements)} mouvements
            </span>
          )}
        </footer>
      </main>
    </div>
  )
}
