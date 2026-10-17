import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createAdminClient, getAdminUser } from '@/lib/admin'
import { CAMPAGNES } from '@/lib/campagnes/definitions'
import { chargerVueCampagne, type VueCampagne } from '@/lib/campagnes/serveur'
import CarteCampagne from './CarteCampagne'
import { Alerte, EnTete } from './ui'

export const metadata: Metadata = { title: 'Campagnes — Admin — La Bonne Quittance' }

export default async function CampagnesPage() {
  const admin = await getAdminUser()
  if (!admin) redirect('/dashboard')

  const maintenant = new Date()
  let vues: VueCampagne[] = []
  let erreur: string | null = null
  try {
    const client = createAdminClient()
    vues = await Promise.all(CAMPAGNES.map(def => chargerVueCampagne(client, def, maintenant)))
  } catch (e) {
    erreur = e instanceof Error ? e.message : String(e)
  }

  return (
    <div className="px-4 lg:px-8 py-6 lg:py-8 max-w-5xl mx-auto space-y-5">
      <EnTete maintenant={maintenant} actualiser="/admin/campagnes" />
      <div>
        <h2 className="text-lg font-bold">Campagnes</h2>
        <p className="text-sm text-gray-500 mt-0.5">
          Emails envoyés automatiquement, selon une règle et un horaire. Expéditeur et réponses : contact@labonnequittance.fr
        </p>
      </div>
      {erreur && <Alerte titre="Données indisponibles">{erreur}</Alerte>}
      {vues.map(vue => <CarteCampagne key={vue.def.id} vue={vue} maintenant={maintenant} />)}
    </div>
  )
}
