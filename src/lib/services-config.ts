// Catalogue de la page /services : services partenaires (liens affiliés) et
// services édités par AYIVI. Ajouter un partenaire = ajouter une entrée ici
// (+ son logo dans public/partners/).

/**
 * Offre limitée dans le temps d'un partenaire (kit qu'il nous fournit) : encart
 * sur sa carte de /services et bandeau du tableau de bord, de `debut` (inclus) à
 * `fin` (exclue). Passé `fin`, plus rien ne s'affiche, sans redéploiement.
 */
export interface OffreTemporaire {
  /** Id des clics du bandeau dans service_clicks, distinct de celui du service (carte /services). */
  id: string
  etiquette: string
  titre: string
  texte: string
  code: string
  mention: string
  /** Lien d'affiliation donné avec le kit du partenaire. */
  url: string
  /** Dates ISO avec le décalage horaire de Paris. */
  debut: string
  fin: string
}

export interface ServiceOffer {
  id: string
  name: string
  kind: 'partenaire' | 'interne'
  description: string
  url: string
  logo: { src: string; width: number; height: number; className: string }
  offres?: OffreTemporaire[]
}

export interface ServiceCategory {
  id: string
  label: string
  offers: ServiceOffer[]
}

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  {
    id: 'assurance',
    label: 'Assurance des loyers',
    offers: [
      {
        id: 'cautioneo',
        name: 'Cautioneo',
        kind: 'partenaire',
        description: 'Sécurisez vos loyers avec une garantie loyers impayés, à un tarif parmi les plus bas du marché.',
        // Lien d'affiliation Cautioneo (referral_id = attribution des contrats, kind=lessor = bailleur).
        // À garder tel quel : pas de paramètres UTM ajoutés, les clics sont comptés côté Simple Analytics.
        url: 'https://www.cautioneo.com/r/?referral_id=4399d743-2b59-4e20-a7a2-6043451db27e&kind=lessor&returnUrl=https%3A%2F%2Fpro.cautioneo.com%2Fpbi%2Fstart%2F',
        logo: { src: '/partners/cautioneo-logo.svg', width: 1075, height: 201, className: 'h-[22px] w-auto' },
        offres: [
          {
            id: 'cautioneo-noel',
            etiquette: 'Offre de Noël',
            titre: '1 mois d\'assurance loyers impayés offert',
            texte: 'Et 24 € de frais de courtage offerts, même si votre locataire est déjà en place. Jusqu\'au 31 décembre, pour une cotisation annuelle.',
            code: 'NOEL26-LAB',
            mention: 'Code à saisir lors de la souscription, sous réserve d\'éligibilité.',
            // Lien du kit « Offre de Noël » de Cautioneo : même referral_id que ci-dessus
            // (attribution des contrats), arrivée sur leur page assurance loyers impayés.
            url: 'https://www.cautioneo.com/r/?referral_id=4399d743-2b59-4e20-a7a2-6043451db27e&kind=lessor&returnUrl=https%3A%2F%2Flp.cautioneo.com%2Fassurance-loyers-impayes%2F',
            debut: '2026-12-01T00:00:00+01:00',
            fin: '2027-01-01T00:00:00+01:00',
          },
        ],
      },
    ],
  },
  {
    id: 'fiscal',
    label: 'Déclaration fiscale',
    offers: [
      {
        id: 'lmnp-simple',
        name: 'LMNP Simple',
        kind: 'interne',
        description: 'Votre déclaration LMNP : 99 € TTC, plusieurs biens, reprise de comptabilité et télétransmission.',
        url: 'https://lmnpsimple.fr/?utm_source=labonnequittance&utm_medium=services&utm_campaign=lbq_services',
        logo: { src: '/promo/lmnp-simple-logo.png', width: 640, height: 285, className: 'h-[34px] w-auto' },
      },
    ],
  },
]

// ── Offres temporaires ────────────────────────────────────────────────────────

const SERVICES = SERVICE_CATEGORIES.flatMap(c => c.offers)

/** Ids de clics de toutes les offres, terminées comprises (enregistrement des clics, /admin). */
export const OFFRE_IDS = SERVICES.flatMap(s => (s.offres ?? []).map(o => o.id))

export function offreEnCours(offre: OffreTemporaire, maintenant: Date = new Date()): boolean {
  const t = maintenant.getTime()
  return t >= Date.parse(offre.debut) && t < Date.parse(offre.fin)
}

/** Offre en cours de ce service (carte de /services), ou null. */
export function offreEnCoursDe(service: ServiceOffer, maintenant: Date = new Date()): OffreTemporaire | null {
  return service.offres?.find(o => offreEnCours(o, maintenant)) ?? null
}

/** Première offre en cours, tous services confondus (bandeau du tableau de bord), ou null. */
export function premiereOffreEnCours(maintenant: Date = new Date()): { service: ServiceOffer; offre: OffreTemporaire } | null {
  for (const service of SERVICES) {
    const offre = offreEnCoursDe(service, maintenant)
    if (offre) return { service, offre }
  }
  return null
}

/** Événement Simple Analytics d'une offre : offre_cautioneo_noel_vue, offre_cautioneo_noel_clic… */
export function evenementOffre(offre: OffreTemporaire, action: string): string {
  return `offre_${offre.id.replace(/-/g, '_')}_${action}`
}
