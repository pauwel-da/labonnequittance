import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { createAdminClient, getAdminUser } from '@/lib/admin'
import type { Contenu } from '@/lib/admin-email'
import { campagneParId } from '@/lib/campagnes/definitions'
import { chargerVueCampagne, lirePiedDePage, type VueCampagne } from '@/lib/campagnes/serveur'
import { Alerte, EnTete } from '../ui'
import DetailCampagne from './DetailCampagne'

export const metadata: Metadata = { title: 'Campagne — Admin — La Bonne Quittance' }

export default async function CampagnePage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ envoi?: string; erreur?: string }>
}) {
  const admin = await getAdminUser()
  if (!admin) redirect('/dashboard')
  const { id } = await params
  const def = campagneParId(id)
  if (!def) notFound()
  const { envoi, erreur: erreurAction } = await searchParams

  const maintenant = new Date()
  let vue: VueCampagne | null = null
  let pied: Contenu | null = null
  let erreur: string | null = null
  try {
    const client = createAdminClient()
    ;[vue, pied] = await Promise.all([chargerVueCampagne(client, def, maintenant, envoi), lirePiedDePage(client)])
  } catch (e) {
    erreur = e instanceof Error ? e.message : String(e)
  }

  return (
    <div className="px-4 lg:px-8 py-6 lg:py-8 max-w-5xl mx-auto space-y-5">
      <EnTete maintenant={maintenant} actualiser={`/admin/campagnes/${def.id}`} />
      {vue && pied
        ? <DetailCampagne vue={vue} pied={pied} maintenant={maintenant} erreurAction={erreurAction} />
        : <Alerte titre="Données indisponibles">{erreur}</Alerte>}
    </div>
  )
}
