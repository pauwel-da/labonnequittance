import { instantParis, partiesParis } from './heure-paris'

// Quand part une campagne et quels comptes elle vise. Module pur (testé sans base).

const HEURE = 3600_000

/** Un créneau manqué à l'heure pile (panne) part encore aux passages suivants, pendant ce délai. */
export const RETARD_MAX_H = 6
/** Un créneau manqué alors que la campagne était active est rattrapé le lendemain, sur 72 h de comptes au plus. */
export const RATTRAPAGE_MAX_H = 72

export interface Fenetre {
  debut: Date
  fin: Date
}

/** Créneau du jour de `maintenant` (date de Paris), à `heure`:00 heure de Paris. */
export function creneauDuJour(maintenant: Date, heure: number, decalageJours = 0): Date {
  const p = partiesParis(maintenant)
  return instantParis(p.annee, p.mois, p.jour + decalageJours, heure)
}

/** Vrai si le créneau doit partir à ce passage : heure atteinte, retard toléré. */
export function creneauDu(maintenant: Date, creneau: Date): boolean {
  const ecart = maintenant.getTime() - creneau.getTime()
  return ecart >= 0 && ecart < RETARD_MAX_H * HEURE
}

/** Prochain créneau : celui du jour s'il n'est pas encore parti (même en retard), sinon celui du lendemain. */
export function prochainCreneau(maintenant: Date, heure: number, dernierCreneau: Date | null): Date {
  const aujourdhui = creneauDuJour(maintenant, heure)
  const parti = dernierCreneau !== null && dernierCreneau.getTime() >= aujourdhui.getTime()
  if (!parti && maintenant.getTime() < aujourdhui.getTime() + RETARD_MAX_H * HEURE) return aujourdhui
  return creneauDuJour(maintenant, heure, 1)
}

/**
 * Comptes visés par un créneau : validés il y a `delaiHeures` à `delaiHeures` + 24 h.
 * La fenêtre prolonge celle du dernier envoi terminé, sans recouvrement. Si le créneau
 * précédent a été manqué alors que la campagne était active, elle remonte jusqu'à lui
 * (72 h au plus) ; une pause, elle, n'est pas rattrapée.
 */
export function fenetreEnvoi(
  creneau: Date,
  delaiHeures: number,
  dernierFin: Date | null,
  actifDepuis: Date | null,
): Fenetre {
  const fin = creneau.getTime() - delaiHeures * HEURE
  let debut = fin - 24 * HEURE
  if (dernierFin) {
    const d = dernierFin.getTime()
    const precedent = creneauDuJour(creneau, partiesParis(creneau).heure, -1)
    const actifAuPrecedent = actifDepuis !== null && actifDepuis.getTime() <= precedent.getTime()
    if (actifAuPrecedent && d < debut) debut = Math.max(d, fin - RATTRAPAGE_MAX_H * HEURE)
    if (d > debut) debut = Math.min(d, fin)
  }
  return { debut: new Date(debut), fin: new Date(fin) }
}

export interface LigneCohorte {
  user_id: string
  email: string
  valide_le: string
  a_quittance: boolean
  exclu: boolean
  deja_relance: boolean
}

/** Répartit les comptes validés : à relancer, déjà une quittance, exclus (désinscrits ou déjà relancés). */
export function trierCohorte(lignes: LigneCohorte[]) {
  const avecQuittance = lignes.filter(l => l.a_quittance)
  const exclus = lignes.filter(l => !l.a_quittance && (l.exclu || l.deja_relance))
  const cibles = lignes.filter(l => !l.a_quittance && !l.exclu && !l.deja_relance)
  return { cibles, avecQuittance, exclus }
}
