'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'

function trackEvent(name: string) {
  if (typeof window !== 'undefined' && 'sa_event' in window) {
    (window as Window & { sa_event: (n: string) => void }).sa_event(name)
  }
}

/** Repli des navigateurs sans presse-papiers (navigateur intégré d'une application, http). */
function copierParSelection(texte: string): boolean {
  const zone = document.createElement('textarea')
  zone.value = texte
  zone.setAttribute('readonly', '')
  zone.style.position = 'fixed'
  zone.style.top = '0'
  zone.style.opacity = '0'
  document.body.appendChild(zone)
  zone.select()
  zone.setSelectionRange(0, texte.length)
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(zone)
  return ok
}

/**
 * Code promo d'un partenaire, copiable d'un clic. Si la copie échoue, le code
 * est sélectionné pour être copié à la main.
 */
export default function CodePromo({ code, evenement, compact = false, className = '' }: {
  code: string
  /** Événement Simple Analytics envoyé à chaque copie réussie. */
  evenement: string
  /** Bouton réduit à son icône sur téléphone (le code tient à côté d'un autre bouton). */
  compact?: boolean
  className?: string
}) {
  const [etat, setEtat] = useState<'attente' | 'copie' | 'echec'>('attente')
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null)
  const codeRef = useRef<HTMLSpanElement>(null)

  useEffect(() => () => {
    if (minuterie.current) clearTimeout(minuterie.current)
  }, [])

  async function copier() {
    let ok: boolean
    try {
      await navigator.clipboard.writeText(code)
      ok = true
    } catch {
      ok = copierParSelection(code)
    }
    setEtat(ok ? 'copie' : 'echec')
    if (ok) trackEvent(evenement)
    else if (codeRef.current) window.getSelection()?.selectAllChildren(codeRef.current)
    if (minuterie.current) clearTimeout(minuterie.current)
    minuterie.current = setTimeout(() => setEtat('attente'), 2500)
  }

  const libelle = etat === 'copie' ? 'Copié' : etat === 'echec' ? 'Copie impossible' : 'Copier'

  return (
    <div className={`flex items-center justify-between gap-3 rounded-xl border-2 border-dashed border-green-300 bg-white pl-3.5 pr-1.5 py-1.5 ${className}`}>
      <span className="min-w-0">
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500">Code</span>
        <span ref={codeRef} className="block font-mono text-base font-bold tracking-wider text-gray-900 whitespace-nowrap select-all">
          {code}
        </span>
      </span>
      <button
        type="button"
        onClick={copier}
        className={`shrink-0 inline-flex items-center justify-center gap-1.5 h-10 rounded-lg bg-green-50 hover:bg-green-100 text-sm font-semibold text-[#00701c] transition-colors ${compact ? 'w-10 sm:w-auto sm:px-3' : 'px-3'}`}
      >
        {etat === 'copie' ? <Check size={16} strokeWidth={2.5} /> : <Copy size={16} />}
        <span className={compact ? 'sr-only sm:not-sr-only' : ''}>{libelle}</span>
      </button>
      <span aria-live="polite" className="sr-only">
        {etat === 'copie' ? 'Code copié.' : etat === 'echec' ? 'Copie impossible : le code est sélectionné.' : ''}
      </span>
    </div>
  )
}
