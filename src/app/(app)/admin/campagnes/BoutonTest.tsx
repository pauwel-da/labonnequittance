'use client'

import { useState, useTransition } from 'react'
import { Loader2, Send } from 'lucide-react'
import type { ValeursCampagne } from '@/lib/campagnes/definitions'
import { envoyerTestCampagne } from './actions'
import { BOUTON_SECONDAIRE } from './styles'

/** Envoie l'email de la campagne à l'admin : l'email enregistré, ou celui du formulaire (`valeurs`). */
export default function BoutonTest({ id, valeurs, libelle = 'Envoyer un test' }: {
  id: string
  valeurs?: () => ValeursCampagne
  libelle?: string
}) {
  const [etat, setEtat] = useState<{ ok: boolean; texte: string } | null>(null)
  const [enCours, demarrer] = useTransition()

  function envoyer() {
    setEtat(null)
    demarrer(async () => {
      const r = await envoyerTestCampagne(id, valeurs?.())
      setEtat('error' in r ? { ok: false, texte: r.error } : { ok: true, texte: `Test envoyé à ${r.email}` })
    })
  }

  return (
    <div className="relative">
      <button type="button" onClick={envoyer} disabled={enCours} className={BOUTON_SECONDAIRE}>
        {enCours ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
        {libelle}
      </button>
      <p
        role="status"
        className={`absolute left-0 top-full mt-1 w-max max-w-xs text-xs ${etat?.ok ? 'text-[#00701c]' : 'text-red-600'}`}
      >
        {etat?.texte}
      </p>
    </div>
  )
}
