import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { resumeRegle } from '@/lib/campagnes/definitions'
import { heure, jourRelatif, nb } from '@/lib/campagnes/format'
import type { VueCampagne } from '@/lib/campagnes/serveur'
import { bilan, pourcentage } from '@/lib/campagnes/stats'
import { BOUTON_PRINCIPAL } from './styles'
import { Alerte, Pastille } from './ui'

// Carte d'une campagne dans /admin/campagnes : statut, règle, prochain et dernier envoi, résultats sur 30 jours.

function Stat({ label, valeur, detail, accent = false }: { label: string; valeur: string; detail: string; accent?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className={`mt-0.5 text-lg font-bold tabular-nums ${accent ? 'text-[#00701c]' : 'text-gray-900'}`}>{valeur}</dd>
      <dd className="mt-0.5 text-xs text-gray-500">{detail}</dd>
    </div>
  )
}

export default function CarteCampagne({ vue, maintenant }: { vue: VueCampagne; maintenant: Date }) {
  const { def, reglages, prochain, envois, suivi } = vue
  const b = bilan(envois, suivi.filter(s => envois.some(e => e.id === s.envoiId)))
  const dernier = envois[0]
  const ouverture = pourcentage(b.ouverts, b.relances)
  const clics = pourcentage(b.cliques, b.relances)
  const conversion = pourcentage(b.convertis, b.relances)

  return (
    <article className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Pastille actif={reglages.actif} />
            <h3 className="text-base font-semibold">{reglages.nom}</h3>
          </div>
          <p className="text-sm text-gray-600">{resumeRegle(reglages)}</p>
        </div>
        <Link href={`/admin/campagnes/${def.id}`} className={BOUTON_PRINCIPAL}>
          Voir la campagne <ArrowRight size={16} />
        </Link>
      </div>

      {vue.erreurs.donnees && <Alerte titre="Données indisponibles">{vue.erreurs.donnees}</Alerte>}

      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-gray-100 pt-4">
        <Stat
          label="Prochain envoi"
          valeur={prochain ? `${jourRelatif(prochain.creneau, maintenant)}, ${heure(prochain.creneau)}` : 'En pause'}
          detail={prochain ? nb(prochain.destinataires.length, 'destinataire prévu', 'destinataires prévus') : 'Aucun envoi prévu'}
        />
        <Stat
          label="Dernier envoi"
          valeur={dernier ? `${jourRelatif(dernier.planifiePour, maintenant)}, ${heure(dernier.planifiePour)}` : '—'}
          detail={dernier
            ? `${nb(dernier.nbEnvoyes, 'envoyé')} · ${dernier.nbEchecs ? nb(dernier.nbEchecs, 'échec') : 'aucun échec'}`
            : 'Aucun envoi pour l’instant'}
        />
        <Stat
          label="Relancés · 30 jours"
          valeur={String(b.relances)}
          detail={b.relances === 0 ? 'Aucune relance pour l’instant'
            : ouverture === null ? 'Ouvertures et clics indisponibles'
            : `${ouverture} % d’ouverture · ${clics ?? 0} % de clics`}
        />
        <Stat
          label="Quittance créée après relance"
          valeur={conversion === null ? '—' : `${conversion} %`}
          detail={`${nb(b.convertis, 'compte')}, sous 7 jours`}
          accent
        />
      </dl>
    </article>
  )
}
