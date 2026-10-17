import { partiesParis } from './heure-paris'

// Dates des pages /admin/campagnes, heure de Paris.

const TZ = 'Europe/Paris'
const jourCourtFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit' })
const jourLongFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: '2-digit' })
const heureFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
const dateFmt = new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' })
const cleJourFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })

type Instant = string | Date
const en = (v: Instant) => (typeof v === 'string' ? new Date(v) : v)

/** « ven. 16/10 » */
export const jourCourt = (v: Instant) => jourCourtFmt.format(en(v))
/** « vendredi 16/10 » */
export const jourLong = (v: Instant) => jourLongFmt.format(en(v))
/** « 18:00 » */
export const heure = (v: Instant) => heureFmt.format(en(v))
/** « 16/10/2026 » */
export const date = (v: Instant) => dateFmt.format(en(v))
/** « jeu. 15/10 à 18:47 » */
export const quand = (v: Instant) => `${jourCourt(v)} à ${heure(v)}`

/** « Aujourd'hui », « Hier », « Demain », sinon « ven. 16/10 ». */
export function jourRelatif(v: Instant, maintenant: Date): string {
  const p = partiesParis(maintenant)
  const cle = (n: number) => new Date(Date.UTC(p.annee, p.mois - 1, p.jour + n)).toISOString().slice(0, 10)
  const jour = cleJourFmt.format(en(v))
  if (jour === cle(0)) return 'Aujourd’hui'
  if (jour === cle(-1)) return 'Hier'
  if (jour === cle(1)) return 'Demain'
  return jourCourt(v)
}

/** « 1 échec », « 3 échecs » (0 au singulier, comme en français). */
export const nb = (n: number, singulier: string, pluriel = `${singulier}s`) => `${n} ${n > 1 ? pluriel : singulier}`
