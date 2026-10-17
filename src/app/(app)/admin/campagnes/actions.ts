'use server'

import { refresh } from 'next/cache'
import { redirect } from 'next/navigation'
import { createAdminClient, getAdminUser } from '@/lib/admin'
import { logAdminEvent } from '@/lib/admin-events'
import { campagneParId, erreurValeurs, lireValeurs } from '@/lib/campagnes/definitions'
import {
  ecrireReglagesCampagne,
  envoyerEmailCampagne,
  lirePiedDePage,
  lireReglagesCampagne,
} from '@/lib/campagnes/serveur'

const SOURCE = 'admin/campagnes'
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Bouton « Mettre en pause » / « Activer » de /admin/campagnes/[id]. */
export async function basculerCampagne(formData: FormData): Promise<void> {
  const admin = await getAdminUser()
  const def = campagneParId(String(formData.get('id') ?? ''))
  if (!admin || !def) return
  let erreur: string | null
  try {
    const client = createAdminClient()
    const lu = await lireReglagesCampagne(client, def)
    erreur = lu.erreur
    if (!erreur) {
      const actif = !lu.reglages.actif
      // Réactivée : les comptes validés pendant la pause ne sont pas rattrapés (planning.ts).
      const actifDepuis = actif ? new Date().toISOString() : lu.reglages.actifDepuis
      erreur = await ecrireReglagesCampagne(client, def, { ...lu.reglages, actif, actifDepuis }, admin.id)
      if (!erreur) {
        await logAdminEvent({
          source: SOURCE,
          level: 'info',
          message: `Campagne « ${lu.reglages.nom} » ${actif ? 'activée' : 'mise en pause'}`,
          userId: admin.id,
        })
      }
    }
  } catch (e) {
    erreur = message(e)
  }
  if (erreur) {
    await logAdminEvent({ source: SOURCE, message: `Campagne ${def.id} non modifiée : ${erreur}`, userId: admin.id })
    redirect(`/admin/campagnes/${def.id}?erreur=bascule`)
  }
  refresh()
}

/** « Enregistrer » de /admin/campagnes/[id]/modifier. Redirige vers la campagne. */
export async function enregistrerCampagne(id: string, brut: unknown): Promise<{ error: string }> {
  const admin = await getAdminUser()
  if (!admin) return { error: 'Non autorisé.' }
  const def = campagneParId(id)
  if (!def) return { error: 'Campagne inconnue.' }
  const valeurs = lireValeurs(brut)
  if (!valeurs) return { error: 'Formulaire invalide.' }
  const invalide = erreurValeurs(valeurs)
  if (invalide) return { error: invalide }

  try {
    const client = createAdminClient()
    const { reglages, erreur } = await lireReglagesCampagne(client, def)
    if (erreur) return { error: erreur }
    const actifDepuis = valeurs.actif && !reglages.actif ? new Date().toISOString() : reglages.actifDepuis
    const err = await ecrireReglagesCampagne(client, def, { ...valeurs, actifDepuis }, admin.id)
    if (err) return { error: err }
    const etat = valeurs.actif === reglages.actif ? '' : valeurs.actif ? ', activée' : ', mise en pause'
    await logAdminEvent({ source: SOURCE, level: 'info', message: `Campagne « ${valeurs.nom} » modifiée${etat}`, userId: admin.id })
  } catch (e) {
    return { error: message(e) }
  }
  redirect(`/admin/campagnes/${def.id}`)
}

/**
 * Envoie l'email de la campagne à l'admin connecté, objet préfixé de « [Test] ».
 * Sans valeurs : l'email enregistré ; avec : celui du formulaire, même non enregistré.
 */
export async function envoyerTestCampagne(id: string, brut?: unknown): Promise<{ ok: true; email: string } | { error: string }> {
  const admin = await getAdminUser()
  if (!admin?.email) return { error: 'Non autorisé.' }
  const def = campagneParId(id)
  if (!def) return { error: 'Campagne inconnue.' }
  try {
    const client = createAdminClient()
    let email
    if (brut === undefined) {
      const { reglages, erreur } = await lireReglagesCampagne(client, def)
      if (erreur) return { error: erreur }
      email = reglages
    } else {
      const valeurs = lireValeurs(brut)
      if (!valeurs) return { error: 'Formulaire invalide.' }
      const invalide = erreurValeurs(valeurs)
      if (invalide) return { error: invalide }
      email = valeurs
    }
    const r = await envoyerEmailCampagne(def, email, await lirePiedDePage(client), admin.email, { test: true })
    return 'erreur' in r ? { error: r.erreur } : { ok: true, email: admin.email }
  } catch (e) {
    return { error: message(e) }
  }
}
