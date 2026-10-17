'use client'

import { useFormStatus } from 'react-dom'
import { Loader2 } from 'lucide-react'

/** Bouton d'envoi d'un formulaire à Server Action, désactivé pendant l'envoi. */
export default function BoutonFormulaire({ className, icone, children }: {
  className: string
  icone: React.ReactNode
  children: React.ReactNode
}) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? <Loader2 size={15} className="animate-spin" /> : icone}
      {children}
    </button>
  )
}
