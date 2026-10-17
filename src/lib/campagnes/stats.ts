// Suivi des campagnes : envois, destinataires et statistiques Brevo. Module pur.

export interface EnvoiCampagne {
  id: string
  planifiePour: string
  fenetreDebut: string
  fenetreFin: string
  statut: 'en_cours' | 'termine' | 'erreur'
  nbValides: number
  nbAvecQuittance: number
  nbExclus: number
  nbEnvoyes: number
  nbEchecs: number
  erreur: string | null
}

export interface SuiviDestinataire {
  id: string
  envoiId: string
  email: string
  valideLe: string
  statut: 'en_cours' | 'envoye' | 'echec'
  messageId: string | null
  erreur: string | null
  envoyeLe: string | null
  /** Première quittance téléchargée ou envoyée dans les 7 jours après la relance. */
  quittanceLe: string | null
  desinscritLe: string | null
  /** null : statistiques Brevo indisponibles. */
  ouvert: boolean | null
  clique: boolean | null
}

/** Événement de GET /v3/smtp/statistics/events (Brevo). */
export interface EvenementBrevo {
  email?: string
  messageId?: string
  event?: string
  link?: string
}

const idMessage = (id: string | null | undefined) => (id ?? '').trim().replace(/^<|>$/g, '').toLowerCase()

/**
 * Ouvertures et clics de chaque destinataire, reconnus par l'identifiant du message
 * (ou l'adresse : une seule relance par compte). Les clics sur « Se désinscrire » et
 * sur l'adresse de contact ne comptent pas. Un clic vaut ouverture (images bloquées).
 */
export function marquerBrevo(suivi: SuiviDestinataire[], evenements: EvenementBrevo[] | null): SuiviDestinataire[] {
  if (!evenements) return suivi.map(s => ({ ...s, ouvert: null, clique: null }))
  const ouverts = new Set<string>()
  const cliques = new Set<string>()
  for (const e of evenements) {
    const type = (e.event ?? '').toLowerCase()
    const cles = [e.messageId ? `m:${idMessage(e.messageId)}` : '', e.email ? `e:${e.email.trim().toLowerCase()}` : ''].filter(Boolean)
    if (type === 'opened') for (const c of cles) ouverts.add(c)
    if (type === 'clicks') {
      const lien = (e.link ?? '').toLowerCase()
      if (lien.includes('/desinscription') || lien.startsWith('mailto:')) continue
      for (const c of cles) {
        cliques.add(c)
        ouverts.add(c)
      }
    }
  }
  return suivi.map(s => {
    const cles = [s.messageId ? `m:${idMessage(s.messageId)}` : '', `e:${s.email}`].filter(Boolean)
    const envoye = s.statut === 'envoye'
    return {
      ...s,
      ouvert: envoye && cles.some(c => ouverts.has(c)),
      clique: envoye && cles.some(c => cliques.has(c)),
    }
  })
}

/** Garde les événements des destinataires de la campagne (le filtre par tag de Brevo n'est qu'une aide). */
export function evenementsDesDestinataires(evenements: EvenementBrevo[], suivi: SuiviDestinataire[]): EvenementBrevo[] {
  const ids = new Set(suivi.filter(s => s.messageId).map(s => idMessage(s.messageId)))
  const emails = new Set(suivi.map(s => s.email))
  return evenements.filter(e =>
    (e.messageId && ids.has(idMessage(e.messageId))) || (!!e.email && emails.has(e.email.trim().toLowerCase())))
}

export interface Bilan {
  valides: number
  relances: number
  echecs: number
  /** null : statistiques Brevo indisponibles. */
  ouverts: number | null
  cliques: number | null
  convertis: number
  desinscrits: number
}

const compter = (suivi: SuiviDestinataire[], f: (s: SuiviDestinataire) => boolean | null) => {
  if (suivi.some(s => s.statut === 'envoye' && f(s) === null)) return null
  return suivi.filter(s => s.statut === 'envoye' && f(s) === true).length
}

/** Totaux d'une période : comptes validés (envois), relancés, ouvertures, clics, quittances, désinscriptions. */
export function bilan(envois: EnvoiCampagne[], suivi: SuiviDestinataire[]): Bilan {
  const envoyes = suivi.filter(s => s.statut === 'envoye')
  return {
    valides: envois.reduce((n, e) => n + e.nbValides, 0),
    relances: envoyes.length,
    echecs: suivi.filter(s => s.statut === 'echec').length,
    ouverts: compter(suivi, s => s.ouvert),
    cliques: compter(suivi, s => s.clique),
    convertis: envoyes.filter(s => s.quittanceLe).length,
    desinscrits: envoyes.filter(s => s.desinscritLe).length,
  }
}

/** Ouvertures, clics et quittances créées, par envoi. */
export function bilanParEnvoi(suivi: SuiviDestinataire[]): Map<string, Pick<Bilan, 'ouverts' | 'cliques' | 'convertis'>> {
  const groupes = new Map<string, SuiviDestinataire[]>()
  for (const s of suivi) groupes.set(s.envoiId, [...(groupes.get(s.envoiId) ?? []), s])
  return new Map([...groupes].map(([id, g]) => {
    const b = bilan([], g)
    return [id, { ouverts: b.ouverts, cliques: b.cliques, convertis: b.convertis }]
  }))
}

/** Pourcentage arrondi, ou null sans base. */
export const pourcentage = (part: number | null, base: number) => (part === null || base === 0 ? null : Math.round((part / base) * 100))
