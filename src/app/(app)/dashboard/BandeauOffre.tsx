'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { ExternalLink, Gift, X } from 'lucide-react'
import CodePromo from '@/components/CodePromo'
import ServiceLink from '../services/ServiceLink'
import { evenementOffre, premiereOffreEnCours, type OffreTemporaire, type ServiceOffer } from '@/lib/services-config'

function trackEvent(name: string) {
  if (typeof window !== 'undefined' && 'sa_event' in window) {
    (window as Window & { sa_event: (n: string) => void }).sa_event(name)
  }
}

const cleMasquee = (offre: OffreTemporaire) => `offre_masquee_${offre.id}`
const cleVue = (offre: OffreTemporaire) => `offre_vue_${offre.id}`

/** Offre en cours à afficher, sauf si l'utilisateur l'a masquée sur cet appareil. */
function offreAAfficher(): { service: ServiceOffer; offre: OffreTemporaire } | null {
  if (typeof window === 'undefined') return null
  const enCours = premiereOffreEnCours()
  if (!enCours) return null
  try {
    if (localStorage.getItem(cleMasquee(enCours.offre))) return null
  } catch {}
  return enCours
}

/**
 * Bandeau de l'offre en cours d'un partenaire (offres de src/lib/services-config.ts)
 * en haut du tableau de bord. Monté par le tableau de bord après le chargement de
 * ses données, donc seulement dans le navigateur : la date et la croix (mémorisée
 * sur l'appareil) se lisent dès le premier rendu, sans saut de mise en page.
 */
export default function BandeauOffre() {
  const [enCours, setEnCours] = useState(offreAAfficher)

  // Une vue comptée par session d'onglet.
  useEffect(() => {
    if (!enCours) return
    try {
      if (sessionStorage.getItem(cleVue(enCours.offre))) return
      sessionStorage.setItem(cleVue(enCours.offre), '1')
    } catch {}
    trackEvent(evenementOffre(enCours.offre, 'vue'))
  }, [enCours])

  if (!enCours) return null
  const { service, offre } = enCours

  function masquer() {
    try {
      localStorage.setItem(cleMasquee(offre), '1')
    } catch {}
    setEnCours(null)
    trackEvent(evenementOffre(offre, 'masquee'))
  }

  return (
    <div className="px-4 lg:px-8 pt-4 max-w-4xl mx-auto">
      <section
        aria-label={`${offre.etiquette} ${service.name}`}
        className="relative bg-white border border-gray-200 rounded-2xl shadow-sm p-4 lg:p-5"
      >
        <button
          type="button"
          onClick={masquer}
          aria-label="Masquer cette offre"
          className="absolute top-2 right-2 w-10 h-10 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
        >
          <X size={18} />
        </button>

        <div className="flex items-center gap-2.5 pr-10">
          <Image
            src={service.logo.src}
            alt={service.name}
            width={service.logo.width}
            height={service.logo.height}
            className={service.logo.className}
          />
          <span className="shrink-0 text-xs font-semibold text-gray-700 bg-gray-100 rounded-full px-2.5 py-0.5">
            Partenaire
          </span>
        </div>

        <div className="mt-3 lg:flex lg:items-end lg:gap-6">
          <div className="min-w-0 lg:flex-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#008020]">
              <Gift size={14} />
              {offre.etiquette}
            </p>
            <h2 className="mt-1 text-lg font-bold leading-snug text-gray-900 text-balance">{offre.titre}</h2>
            <p className="mt-1 text-sm leading-relaxed text-gray-600">{offre.texte}</p>
          </div>
          {/* Code et bouton côte à côte sur téléphone dès qu'ils tiennent (390 px et plus),
              l'un sous l'autre sinon, et dans la colonne de droite sur ordinateur. */}
          <div className="mt-3.5 lg:mt-0 lg:w-72 lg:shrink-0 flex flex-wrap gap-2">
            <CodePromo code={offre.code} evenement={evenementOffre(offre, 'code_copie')} compact className="flex-[1_1_184px]" />
            <ServiceLink
              href={offre.url}
              serviceId={offre.id}
              event={evenementOffre(offre, 'clic')}
              className="flex-[1_1_120px] min-h-11 px-3 flex items-center justify-center gap-2 bg-[#008020] hover:bg-green-800 text-white rounded-xl text-sm font-semibold whitespace-nowrap transition-colors"
            >
              Voir l&apos;offre
              <ExternalLink size={15} />
              <span className="sr-only">(s&apos;ouvre dans un nouvel onglet)</span>
            </ServiceLink>
          </div>
        </div>

        <p className="mt-3 text-xs text-gray-500">{offre.mention}</p>
      </section>
    </div>
  )
}
