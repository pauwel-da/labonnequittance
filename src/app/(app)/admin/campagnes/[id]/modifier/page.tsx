import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { createAdminClient, getAdminUser } from '@/lib/admin'
import { campagneParId } from '@/lib/campagnes/definitions'
import { lirePiedDePage, lireReglagesCampagne } from '@/lib/campagnes/serveur'
import { Alerte, EnTete } from '../../ui'
import CampagneForm from './CampagneForm'

export const metadata: Metadata = { title: 'Modifier la campagne — Admin — La Bonne Quittance' }

export default async function ModifierCampagnePage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminUser()
  if (!admin) redirect('/dashboard')
  const { id } = await params
  const def = campagneParId(id)
  if (!def) notFound()

  const maintenant = new Date()
  let donnees: Awaited<ReturnType<typeof charger>> | null = null
  let erreur: string | null = null
  try {
    donnees = await charger(def)
  } catch (e) {
    erreur = e instanceof Error ? e.message : String(e)
  }

  return (
    <div className="px-4 lg:px-8 py-6 lg:py-8 max-w-6xl mx-auto space-y-5">
      <EnTete maintenant={maintenant} actualiser={`/admin/campagnes/${def.id}/modifier`} />
      <div className="space-y-2">
        <Link href={`/admin/campagnes/${def.id}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-gray-900">
          <ArrowLeft size={16} /> {donnees?.reglages.nom ?? def.defaut.nom}
        </Link>
        <h2 className="text-xl font-bold">Modifier la campagne</h2>
      </div>
      {(erreur ?? donnees?.erreur) && <Alerte titre="Réglages indisponibles">{erreur ?? donnees?.erreur}</Alerte>}
      {donnees && !donnees.erreur && <CampagneForm id={def.id} reglages={donnees.reglages} piedDePage={donnees.pied} />}
    </div>
  )
}

async function charger(def: NonNullable<ReturnType<typeof campagneParId>>) {
  const client = createAdminClient()
  const [{ reglages, erreur }, pied] = await Promise.all([lireReglagesCampagne(client, def), lirePiedDePage(client)])
  return { reglages, erreur, pied }
}
