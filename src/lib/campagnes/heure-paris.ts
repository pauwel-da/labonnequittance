// Heure de Paris (Europe/Paris), été comme hiver, sans dépendance.

const PARTIES = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Paris',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
})

export interface PartiesParis {
  annee: number
  mois: number
  jour: number
  heure: number
  minute: number
  seconde: number
}

export function partiesParis(d: Date): PartiesParis {
  const v: Record<string, number> = {}
  for (const p of PARTIES.formatToParts(d)) if (p.type !== 'literal') v[p.type] = Number(p.value)
  return { annee: v.year, mois: v.month, jour: v.day, heure: v.hour, minute: v.minute, seconde: v.second }
}

/** Avance de Paris sur UTC à cet instant, en ms : 1 h l'hiver, 2 h l'été. */
function avance(t: number): number {
  const p = partiesParis(new Date(t))
  return Date.UTC(p.annee, p.mois - 1, p.jour, p.heure, p.minute, p.seconde) - Math.floor(t / 1000) * 1000
}

/** Instant d'une date et d'une heure de Paris. Un jour hors du mois déborde : 32/10 = 01/11. */
export function instantParis(annee: number, mois: number, jour: number, heure: number, minute = 0): Date {
  const local = Date.UTC(annee, mois - 1, jour, heure, minute)
  // Deux passes : l'avance à retenir est celle de l'instant cherché, pas celle de l'estimation.
  return new Date(local - avance(local - avance(local)))
}
