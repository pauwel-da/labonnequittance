import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/admin'
import { logAdminEvent } from '@/lib/admin-events'
import { executerCampagnesDues } from '@/lib/campagnes/serveur'

// Appelée chaque heure pile par pg_cron (supabase/campagnes-cron.sql), avec un jeton
// à usage unique créé par la base : sans lui, rien ne part. Envoie les campagnes
// actives dont c'est l'heure (heure de Paris) ; les autres passages ne font rien.
export const maxDuration = 60

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: Request) {
  const corps = (await request.json().catch(() => null)) as { jeton?: unknown } | null
  const jeton = typeof corps?.jeton === 'string' && UUID.test(corps.jeton) ? corps.jeton : null
  if (!jeton) return NextResponse.json({ erreur: 'Jeton manquant.' }, { status: 401 })

  try {
    const client = createAdminClient()
    const { data: valide, error } = await client.rpc('campagne_consommer_jeton', { p_jeton: jeton })
    if (error) throw new Error(`Jeton invérifiable : ${error.message} (supabase/campagnes.sql exécuté ?)`)
    if (valide !== true) return NextResponse.json({ erreur: 'Jeton invalide ou expiré.' }, { status: 401 })
    return NextResponse.json({ resultats: await executerCampagnesDues(client) })
  } catch (e) {
    const erreur = e instanceof Error ? e.message : String(e)
    await logAdminEvent({ source: 'api/cron/campagnes', message: erreur })
    return NextResponse.json({ erreur }, { status: 500 })
  }
}
