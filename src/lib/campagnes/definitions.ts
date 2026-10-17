import {
  SITE_URL,
  contenuVide,
  estContenu,
  lienSur,
  type BoutonAction,
  type Contenu,
} from '@/lib/admin-email'

// Campagnes d'emails automatiques (/admin/campagnes) : définitions et réglages.
// Module pur : utilisé par l'envoi (serveur) comme par le formulaire (navigateur).

export const DELAIS_HEURES = [24, 48, 72] as const
export type DelaiHeures = (typeof DELAIS_HEURES)[number]

export interface ReglagesCampagne {
  nom: string
  actif: boolean
  /** Dernière activation : les comptes validés pendant une pause ne sont pas rattrapés. */
  actifDepuis: string | null
  /** Heure d'envoi, heure de Paris (0 à 23). */
  heure: number
  /** Relance des comptes validés il y a `delaiHeures` à `delaiHeures` + 24 h. */
  delaiHeures: DelaiHeures
  objet: string
  corps: Contenu
  bouton: BoutonAction | null
}

/** Ce que le formulaire « Modifier la campagne » envoie. */
export type ValeursCampagne = Omit<ReglagesCampagne, 'actifDepuis'>

export interface DefinitionCampagne {
  id: string
  /** Tag Brevo des envois : statistiques d'ouverture et de clics. */
  tag: string
  defaut: ReglagesCampagne
}

export const RELANCE_SANS_QUITTANCE: DefinitionCampagne = {
  id: 'relance-sans-quittance',
  tag: 'campagne-relance-sans-quittance',
  defaut: {
    nom: 'Relance : compte validé sans quittance',
    // Inactive tant que l'admin ne l'a pas activée (après un email de test).
    actif: false,
    actifDepuis: null,
    heure: 18,
    delaiHeures: 24,
    objet: 'Votre première quittance vous attend',
    corps: {
      format: 'texte',
      contenu: [
        'Bonjour,',
        '',
        "Votre compte La Bonne Quittance est prêt, mais vous n'avez pas encore créé de quittance.",
        '',
        'Il suffit de renseigner votre bien, votre locataire et le loyer : votre quittance est prête en quelques minutes, au format PDF.',
        '',
        '[bouton]',
        '',
        'Une question ? Répondez simplement à cet email.',
        '',
        "L'équipe La Bonne Quittance",
      ].join('\n'),
    },
    bouton: { texte: 'Créer ma première quittance', url: `${SITE_URL}/dashboard` },
  },
}

export const CAMPAGNES: DefinitionCampagne[] = [RELANCE_SANS_QUITTANCE]

export function campagneParId(id: string): DefinitionCampagne | null {
  return CAMPAGNES.find(c => c.id === id) ?? null
}

/** Clé des réglages dans admin_settings (supabase/emails.sql). */
export const cleReglages = (id: string) => `campagne:${id}`

export const heureTexte = (h: number) => `${String(h).padStart(2, '0')}:00`

/** « Chaque jour à 18:00 · comptes validés il y a 24 à 48 h, sans quittance · une seule relance par compte » */
export function resumeRegle(r: Pick<ReglagesCampagne, 'heure' | 'delaiHeures'>): string {
  return `Chaque jour à ${heureTexte(r.heure)} · comptes validés il y a ${r.delaiHeures} à ${r.delaiHeures + 24} h, sans quittance · une seule relance par compte`
}

function estBouton(v: unknown): v is BoutonAction {
  return !!v && typeof v === 'object' && typeof (v as BoutonAction).texte === 'string' && typeof (v as BoutonAction).url === 'string'
}

function estHeure(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23
}

function estDelai(v: unknown): v is DelaiHeures {
  return DELAIS_HEURES.includes(v as DelaiHeures)
}

/** Réglages lus dans admin_settings, complétés par ceux par défaut. */
export function lireReglages(v: unknown, defaut: ReglagesCampagne): ReglagesCampagne {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return {
    nom: typeof r.nom === 'string' && r.nom.trim() ? r.nom : defaut.nom,
    actif: typeof r.actif === 'boolean' ? r.actif : defaut.actif,
    actifDepuis: typeof r.actifDepuis === 'string' ? r.actifDepuis : defaut.actifDepuis,
    heure: estHeure(r.heure) ? r.heure : defaut.heure,
    delaiHeures: estDelai(r.delaiHeures) ? r.delaiHeures : defaut.delaiHeures,
    objet: typeof r.objet === 'string' ? r.objet : defaut.objet,
    corps: estContenu(r.corps) ? r.corps : defaut.corps,
    bouton: r.bouton === null ? null : estBouton(r.bouton) ? r.bouton : defaut.bouton,
  }
}

/** Valeurs reçues du formulaire si leur forme est correcte, sinon null. */
export function lireValeurs(v: unknown): ValeursCampagne | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Record<string, unknown>
  if (typeof r.nom !== 'string' || typeof r.actif !== 'boolean' || !estHeure(r.heure) || !estDelai(r.delaiHeures)) return null
  if (typeof r.objet !== 'string' || !estContenu(r.corps) || !(r.bouton === null || estBouton(r.bouton))) return null
  return {
    nom: r.nom,
    actif: r.actif,
    heure: r.heure,
    delaiHeures: r.delaiHeures,
    objet: r.objet,
    corps: { format: r.corps.format, contenu: r.corps.contenu },
    bouton: r.bouton === null ? null : { texte: r.bouton.texte, url: r.bouton.url },
  }
}

/** Ce qui empêche d'enregistrer ou d'envoyer ces valeurs, ou null. */
export function erreurValeurs(v: ValeursCampagne): string | null {
  if (!v.nom.trim()) return 'Nom de la campagne manquant.'
  if (v.nom.length > 120) return 'Nom trop long (120 caractères maximum).'
  if (!v.objet.trim()) return 'Objet manquant.'
  if (v.objet.length > 200) return 'Objet trop long (200 caractères maximum).'
  if (contenuVide(v.corps)) return 'Le message est vide.'
  if (v.corps.contenu.length > 20_000) return 'Message trop long.'
  if (v.bouton && (!v.bouton.texte.trim() || !lienSur(v.bouton.url))) {
    return 'Le bouton a besoin d’un texte et d’un lien qui commence par https://'
  }
  return null
}
