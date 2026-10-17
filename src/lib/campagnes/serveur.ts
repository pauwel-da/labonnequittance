import type { SupabaseClient } from '@supabase/supabase-js'
import { logAdminEvent } from '@/lib/admin-events'
import {
  CLE_PIED_DE_PAGE,
  EMAIL_EXPEDITEUR,
  PIED_DE_PAGE_DEFAUT,
  construireEmailHtml,
  estContenu,
  type Contenu,
} from '@/lib/admin-email'
import { lienDesinscription } from '@/lib/email-desinscription'
import {
  CAMPAGNES,
  cleReglages,
  lireReglages,
  type DefinitionCampagne,
  type ReglagesCampagne,
} from './definitions'
import {
  creneauDu,
  creneauDuJour,
  fenetreEnvoi,
  prochainCreneau,
  trierCohorte,
  type Fenetre,
  type LigneCohorte,
} from './planning'
import {
  evenementsDesDestinataires,
  marquerBrevo,
  type EnvoiCampagne,
  type EvenementBrevo,
  type SuiviDestinataire,
} from './stats'

// Campagnes : réglages, envoi d'un créneau (appelé chaque heure par pg_cron) et
// données des pages /admin/campagnes. Serveur uniquement (client service_role).

const SOURCE = 'campagnes'
const JOUR = 86_400_000
/** Les envois s'arrêtent avant la limite de la fonction (60 s) ; le reste repart au créneau suivant. */
const BUDGET_MS = 45_000
const EN_PARALLELE = 3
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
const indisponible = (texte: string) => `${texte} (supabase/campagnes.sql exécuté ?)`

// ── Réglages ──────────────────────────────────────────────────────────────────

export async function lireReglagesCampagne(
  client: SupabaseClient,
  def: DefinitionCampagne,
): Promise<{ reglages: ReglagesCampagne; erreur: string | null }> {
  const { data, error } = await client.from('admin_settings').select('value').eq('key', cleReglages(def.id)).maybeSingle()
  if (error) return { reglages: def.defaut, erreur: `Réglages illisibles : ${error.message} (supabase/emails.sql exécuté ?)` }
  return { reglages: lireReglages(data?.value, def.defaut), erreur: null }
}

/** Renvoie le message d'erreur, ou null. */
export async function ecrireReglagesCampagne(
  client: SupabaseClient,
  def: DefinitionCampagne,
  reglages: ReglagesCampagne,
  adminId: string,
): Promise<string | null> {
  const { error } = await client.from('admin_settings').upsert({
    key: cleReglages(def.id),
    value: reglages,
    updated_at: new Date().toISOString(),
    updated_by: adminId,
  })
  return error ? `Enregistrement impossible : ${error.message} (supabase/emails.sql exécuté ?)` : null
}

/** Pied de page commun avec /admin/emails. */
export async function lirePiedDePage(client: SupabaseClient): Promise<Contenu> {
  const { data } = await client.from('admin_settings').select('value').eq('key', CLE_PIED_DE_PAGE).maybeSingle()
  return data && estContenu(data.value) ? data.value : PIED_DE_PAGE_DEFAUT
}

// ── Envoi d'un email ──────────────────────────────────────────────────────────

type ContenuEmail = Pick<ReglagesCampagne, 'objet' | 'corps' | 'bouton'>

/**
 * Envoie l'email d'une campagne à une adresse (Brevo). En test : objet préfixé de
 * « [Test] », lien de désinscription sans effet, hors statistiques de la campagne.
 */
export async function envoyerEmailCampagne(
  def: DefinitionCampagne,
  email: ContenuEmail,
  pied: Contenu,
  destinataire: string,
  options: { test?: boolean; cleIdempotence?: string } = {},
): Promise<{ messageId: string | null } | { erreur: string }> {
  const apiKey = process.env.BREVO_API_KEY
  if (!apiKey) return { erreur: 'BREVO_API_KEY absente des variables d’environnement.' }
  const lien = lienDesinscription(destinataire, { test: options.test })
  if (!lien) return { erreur: 'SUPABASE_SERVICE_ROLE_KEY absente : lien de désinscription impossible.' }

  const objet = email.objet.trim()
  const body: Record<string, unknown> = {
    sender: EMAIL_EXPEDITEUR,
    replyTo: EMAIL_EXPEDITEUR,
    to: [{ email: destinataire }],
    subject: options.test ? `[Test] ${objet}` : objet,
    htmlContent: construireEmailHtml({ objet, corps: email.corps, bouton: email.bouton, piedDePage: pied, lienDesinscription: lien }),
    tags: [options.test ? 'admin' : def.tag],
  }
  // Un envoi repris après une coupure ne part pas en double.
  if (options.cleIdempotence) body.headers = { IdempotencyKey: options.cleIdempotence }

  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })
    const json = (await res.json().catch(() => ({}))) as { messageId?: unknown; message?: string }
    if (res.ok) return { messageId: typeof json.messageId === 'string' ? json.messageId : null }
    return { erreur: `Brevo ${res.status}${json.message ? ` : ${json.message}` : ''}` }
  } catch (e) {
    return { erreur: `Brevo injoignable : ${message(e)}` }
  }
}

// ── Envoi d'un créneau ────────────────────────────────────────────────────────

async function cohorte(client: SupabaseClient, id: string, f: Fenetre): Promise<LigneCohorte[]> {
  const { data, error } = await client.rpc('campagne_cohorte', {
    p_campagne: id,
    p_debut: f.debut.toISOString(),
    p_fin: f.fin.toISOString(),
  })
  if (error) throw new Error(indisponible(`Comptes illisibles : ${error.message}`))
  return (data ?? []) as LigneCohorte[]
}

/** Fin de la fenêtre du dernier envoi terminé avant ce créneau. */
async function finDernierEnvoi(client: SupabaseClient, id: string, avant: Date): Promise<Date | null> {
  const { data, error } = await client
    .from('campagne_envois')
    .select('fenetre_fin')
    .eq('campagne', id)
    .eq('statut', 'termine')
    .lt('planifie_pour', avant.toISOString())
    .order('planifie_pour', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(indisponible(`Envois illisibles : ${error.message}`))
  return data ? new Date(data.fenetre_fin) : null
}

const dateOuNull = (v: string | null) => (v ? new Date(v) : null)

export interface ResultatCreneau {
  campagne: string
  statut: 'inactive' | 'pas-l-heure' | 'deja-parti' | 'termine' | 'erreur'
  creneau?: string
  envoyes?: number
  echecs?: number
  erreur?: string
}

/** Passage du planificateur : envoie chaque campagne active dont c'est l'heure (une fois par créneau). */
export async function executerCampagnesDues(client: SupabaseClient, maintenant = new Date()): Promise<ResultatCreneau[]> {
  const resultats: ResultatCreneau[] = []
  for (const def of CAMPAGNES) {
    try {
      resultats.push(await executerCreneau(client, def, maintenant))
    } catch (e) {
      await logAdminEvent({ source: SOURCE, message: `Campagne ${def.id} : ${message(e)}` })
      resultats.push({ campagne: def.id, statut: 'erreur', erreur: message(e) })
    }
  }
  return resultats
}

async function executerCreneau(client: SupabaseClient, def: DefinitionCampagne, maintenant: Date): Promise<ResultatCreneau> {
  const depart = Date.now()
  const { reglages, erreur } = await lireReglagesCampagne(client, def)
  if (erreur) throw new Error(erreur)
  if (!reglages.actif) return { campagne: def.id, statut: 'inactive' }
  const creneau = creneauDuJour(maintenant, reglages.heure)
  if (!creneauDu(maintenant, creneau)) return { campagne: def.id, statut: 'pas-l-heure' }

  const fenetre = fenetreEnvoi(
    creneau,
    reglages.delaiHeures,
    await finDernierEnvoi(client, def.id, creneau),
    dateOuNull(reglages.actifDepuis),
  )
  // La contrainte unique (campagne, créneau) : un créneau ne part qu'une fois, même si deux passages se croisent.
  const { data: envoi, error } = await client
    .from('campagne_envois')
    .insert({
      campagne: def.id,
      planifie_pour: creneau.toISOString(),
      fenetre_debut: fenetre.debut.toISOString(),
      fenetre_fin: fenetre.fin.toISOString(),
    })
    .select('id')
    .single()
  if (error?.code === '23505') return { campagne: def.id, statut: 'deja-parti', creneau: creneau.toISOString() }
  if (error || !envoi) throw new Error(indisponible(`Envoi non enregistré : ${error?.message ?? 'réponse vide'}`))

  const majEnvoi = async (champs: Record<string, unknown>) => {
    const { error: e } = await client.from('campagne_envois').update(champs).eq('id', envoi.id)
    if (e) console.error('[campagnes] envoi non mis à jour', e.message)
  }

  try {
    const lignes = await cohorte(client, def.id, fenetre)
    const { cibles, avecQuittance, exclus } = trierCohorte(lignes)
    await majEnvoi({ nb_valides: lignes.length, nb_avec_quittance: avecQuittance.length, nb_exclus: exclus.length })

    const pied = cibles.length ? await lirePiedDePage(client) : PIED_DE_PAGE_DEFAUT
    const file = [...cibles]
    let envoyes = 0
    let echecs = 0
    let arret: string | null = null
    const traiter = async () => {
      for (let c = file.shift(); c; c = file.shift()) {
        if (arret || Date.now() - depart > BUDGET_MS) {
          file.unshift(c)
          return
        }
        // La ligne d'abord : la contrainte unique (campagne, compte) garantit une seule relance.
        const { data: ligne, error: e } = await client
          .from('campagne_destinataires')
          .upsert(
            { envoi_id: envoi.id, campagne: def.id, user_id: c.user_id, email: c.email, valide_le: c.valide_le },
            { onConflict: 'campagne,user_id', ignoreDuplicates: true },
          )
          .select('id')
        if (e) {
          arret = `Destinataire non enregistré : ${e.message}`
          file.unshift(c)
          return
        }
        if (!ligne?.length) continue // relancé entre-temps par un autre passage
        const r = await envoyerEmailCampagne(def, reglages, pied, c.email, { cleIdempotence: `${def.id}-${c.user_id}` })
        const maj = 'erreur' in r
          ? { statut: 'echec', erreur: r.erreur }
          : { statut: 'envoye', message_id: r.messageId, envoye_le: new Date().toISOString() }
        if ('erreur' in r) echecs++
        else envoyes++
        const { error: e2 } = await client.from('campagne_destinataires').update(maj).eq('id', ligne[0].id)
        if (e2) console.error('[campagnes] destinataire non mis à jour', e2.message)
      }
    }
    await Promise.all(Array.from({ length: Math.min(EN_PARALLELE, file.length) }, traiter))

    const nonTraites = file.length
    const statut = nonTraites ? 'erreur' : 'termine'
    await majEnvoi({
      statut,
      nb_envoyes: envoyes,
      nb_echecs: echecs,
      erreur: nonTraites ? `${arret ?? 'Temps dépassé'} : ${nonTraites} compte(s) repris au prochain envoi.` : null,
      fin: new Date().toISOString(),
    })
    const s = (n: number) => (n > 1 ? 's' : '')
    await logAdminEvent({
      source: SOURCE,
      level: echecs || nonTraites ? 'warning' : 'info',
      message: `Campagne « ${reglages.nom} » : ${envoyes} envoyé${s(envoyes)}, ${echecs} échec${s(echecs)}`
        + `${nonTraites ? `, ${nonTraites} non traité${s(nonTraites)}` : ''} (${lignes.length} compte${s(lignes.length)} validé${s(lignes.length)})`,
      meta: {
        campagne: def.id,
        creneau: creneau.toISOString(),
        fenetre: { debut: fenetre.debut.toISOString(), fin: fenetre.fin.toISOString() },
        avecQuittance: avecQuittance.length,
        exclus: exclus.length,
      },
    })
    return { campagne: def.id, statut, creneau: creneau.toISOString(), envoyes, echecs }
  } catch (e) {
    await majEnvoi({ statut: 'erreur', erreur: message(e).slice(0, 1000), fin: new Date().toISOString() })
    throw e
  }
}

// ── Données des pages ─────────────────────────────────────────────────────────

interface LigneEnvoi {
  id: string
  planifie_pour: string
  fenetre_debut: string
  fenetre_fin: string
  statut: EnvoiCampagne['statut']
  nb_valides: number
  nb_avec_quittance: number
  nb_exclus: number
  nb_envoyes: number
  nb_echecs: number
  erreur: string | null
}

interface LigneSuivi {
  id: string
  envoi_id: string
  email: string
  valide_le: string
  statut: SuiviDestinataire['statut']
  message_id: string | null
  erreur: string | null
  envoye_le: string | null
  quittance_le: string | null
  desinscrit_le: string | null
}

const lireEnvoi = (r: LigneEnvoi): EnvoiCampagne => ({
  id: r.id,
  planifiePour: r.planifie_pour,
  fenetreDebut: r.fenetre_debut,
  fenetreFin: r.fenetre_fin,
  statut: r.statut,
  nbValides: r.nb_valides,
  nbAvecQuittance: r.nb_avec_quittance,
  nbExclus: r.nb_exclus,
  nbEnvoyes: r.nb_envoyes,
  nbEchecs: r.nb_echecs,
  erreur: r.erreur,
})

const lireSuivi = (r: LigneSuivi): SuiviDestinataire => ({
  id: r.id,
  envoiId: r.envoi_id,
  email: r.email,
  valideLe: r.valide_le,
  statut: r.statut,
  messageId: r.message_id,
  erreur: r.erreur,
  envoyeLe: r.envoye_le,
  quittanceLe: r.quittance_le,
  desinscritLe: r.desinscrit_le,
  ouvert: null,
  clique: null,
})

const PAGE_BREVO = 2500

/** Événements Brevo (ouvertures, clics) des destinataires, depuis la plus ancienne relance affichée. */
async function evenementsBrevo(tag: string, suivi: SuiviDestinataire[]): Promise<{ evenements: EvenementBrevo[] } | { erreur: string }> {
  const dates = suivi.flatMap(s => (s.envoyeLe ? [Date.parse(s.envoyeLe)] : []))
  if (!dates.length) return { evenements: [] }
  const apiKey = process.env.BREVO_API_KEY
  if (!apiKey) return { erreur: 'BREVO_API_KEY absente : ouvertures et clics indisponibles.' }

  const fin = new Date()
  const debut = new Date(Math.max(Math.min(...dates) - JOUR, fin.getTime() - 89 * JOUR)) // 90 jours au plus chez Brevo
  const jour = (d: Date) => d.toISOString().slice(0, 10)

  const lire = async (avecTag: boolean): Promise<{ evenements: EvenementBrevo[] } | { erreur: string; statut?: number }> => {
    const evenements: EvenementBrevo[] = []
    for (let page = 0; page < 8; page++) {
      const params = new URLSearchParams({
        limit: String(PAGE_BREVO),
        offset: String(page * PAGE_BREVO),
        startDate: jour(debut),
        endDate: jour(fin),
        sort: 'desc',
      })
      if (avecTag) params.set('tags', JSON.stringify([tag]))
      try {
        const res = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?${params}`, {
          headers: { 'api-key': apiKey, accept: 'application/json' },
          cache: 'no-store',
          signal: AbortSignal.timeout(10_000),
        })
        const json = (await res.json().catch(() => ({}))) as { events?: EvenementBrevo[]; message?: string }
        if (!res.ok) {
          return { statut: res.status, erreur: `Statistiques Brevo indisponibles (${res.status}${json.message ? ` : ${json.message}` : ''}).` }
        }
        const lot = Array.isArray(json.events) ? json.events : []
        evenements.push(...evenementsDesDestinataires(lot, suivi))
        if (lot.length < PAGE_BREVO) break
      } catch (e) {
        return { erreur: `Brevo injoignable : ${message(e)}` }
      }
    }
    return { evenements }
  }

  const avecTag = await lire(true)
  // Filtre par tag refusé : tous les événements de la période, triés ensuite par destinataire.
  return 'statut' in avecTag && avecTag.statut === 400 ? lire(false) : avecTag
}

export interface VueCampagne {
  def: DefinitionCampagne
  reglages: ReglagesCampagne
  /** Prochain créneau et comptes qu'il relancerait à cette heure-ci ; null en pause. */
  prochain: {
    creneau: string
    enRetard: boolean
    fenetre: { debut: string; fin: string }
    destinataires: { email: string; valideLe: string }[]
  } | null
  /** Envois des 30 derniers jours, le plus récent d'abord. */
  envois: EnvoiCampagne[]
  /** Destinataires de ces envois (et de l'envoi choisi), avec ouvertures, clics et quittances. */
  suivi: SuiviDestinataire[]
  envoiChoisi: EnvoiCampagne | null
  /** Dernier appel du planificateur (pg_cron). */
  dernierPassage: string | null
  erreurs: { donnees: string | null; brevo: string | null; prochain: string | null }
}

export async function chargerVueCampagne(
  client: SupabaseClient,
  def: DefinitionCampagne,
  maintenant: Date,
  envoiChoisiId?: string,
): Promise<VueCampagne> {
  const depuis = new Date(maintenant.getTime() - 30 * JOUR).toISOString()
  const choisi = envoiChoisiId && UUID.test(envoiChoisiId) ? envoiChoisiId : null
  const { reglages, erreur } = await lireReglagesCampagne(client, def)
  const vue: VueCampagne = {
    def,
    reglages,
    prochain: null,
    envois: [],
    suivi: [],
    envoiChoisi: null,
    dernierPassage: null,
    erreurs: { donnees: erreur, brevo: null, prochain: null },
  }

  const [envois, envoiChoisi, suivi, passage] = await Promise.all([
    client.from('campagne_envois').select('*').eq('campagne', def.id).gte('planifie_pour', depuis).order('planifie_pour', { ascending: false }),
    choisi
      ? client.from('campagne_envois').select('*').eq('campagne', def.id).eq('id', choisi).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    client.rpc('campagne_suivi', { p_campagne: def.id, p_depuis: depuis, p_envoi: choisi }),
    client.from('campagne_jetons_cron').select('utilise_le').not('utilise_le', 'is', null)
      .order('utilise_le', { ascending: false }).limit(1).maybeSingle(),
  ])
  const erreurLecture = envois.error ?? suivi.error ?? envoiChoisi.error
  if (erreurLecture) {
    vue.erreurs.donnees = indisponible(`Envois illisibles : ${erreurLecture.message}`)
    return vue
  }
  vue.envois = ((envois.data ?? []) as LigneEnvoi[]).map(lireEnvoi)
  vue.envoiChoisi = envoiChoisi.data
    ? lireEnvoi(envoiChoisi.data as LigneEnvoi)
    : vue.envois.find(e => e.nbEnvoyes + e.nbEchecs > 0) ?? vue.envois[0] ?? null
  vue.dernierPassage = (passage.data as { utilise_le: string } | null)?.utilise_le ?? null

  const lignes = ((suivi.data ?? []) as LigneSuivi[]).map(lireSuivi)
  const brevo = await evenementsBrevo(def.tag, lignes)
  if ('erreur' in brevo) vue.erreurs.brevo = brevo.erreur
  vue.suivi = marquerBrevo(lignes, 'erreur' in brevo ? null : brevo.evenements)

  if (reglages.actif) {
    try {
      const dernier = vue.envois[0] ? new Date(vue.envois[0].planifiePour) : null
      const creneau = prochainCreneau(maintenant, reglages.heure, dernier)
      const fenetre = fenetreEnvoi(
        creneau,
        reglages.delaiHeures,
        await finDernierEnvoi(client, def.id, creneau),
        dateOuNull(reglages.actifDepuis),
      )
      const { cibles } = trierCohorte(await cohorte(client, def.id, fenetre))
      vue.prochain = {
        creneau: creneau.toISOString(),
        enRetard: creneau.getTime() <= maintenant.getTime(),
        fenetre: { debut: fenetre.debut.toISOString(), fin: fenetre.fin.toISOString() },
        destinataires: cibles.map(c => ({ email: c.email, valideLe: c.valide_le })),
      }
    } catch (e) {
      vue.erreurs.prochain = message(e)
    }
  }
  return vue
}
