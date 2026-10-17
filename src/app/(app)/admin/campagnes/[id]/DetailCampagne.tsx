import Link from 'next/link'
import { ArrowLeft, Ban, Check, Clock, Pause, Pencil, Play } from 'lucide-react'
import { EMAIL_EXPEDITEUR, SITE_URL, construireEmailHtml, type Contenu } from '@/lib/admin-email'
import { heureTexte } from '@/lib/campagnes/definitions'
import { date, heure, jourCourt, jourLong, jourRelatif, nb, quand } from '@/lib/campagnes/format'
import type { VueCampagne } from '@/lib/campagnes/serveur'
import {
  bilan,
  bilanParEnvoi,
  pourcentage,
  type Bilan,
  type EnvoiCampagne,
  type SuiviDestinataire,
} from '@/lib/campagnes/stats'
import { basculerCampagne } from '../actions'
import BoutonFormulaire from '../BoutonFormulaire'
import BoutonTest from '../BoutonTest'
import { BOUTON_PRINCIPAL, BOUTON_SECONDAIRE } from '../styles'
import { Alerte, Carte, Pastille, Tuile } from '../ui'

// Page d'une campagne (/admin/campagnes/[id]) : rendu seul, à partir des données chargées par page.tsx.

/** Envois affichés dans l'historique (les statistiques couvrent 30 jours). */
const HISTORIQUE = 14
/** Sans appel de pg_cron depuis 2 h (il passe chaque heure), la planification est en panne. */
const PLANIFICATEUR_SILENCIEUX_MS = 2 * 3600_000

export default function DetailCampagne({ vue, pied, maintenant, erreurAction }: {
  vue: VueCampagne
  pied: Contenu
  maintenant: Date
  erreurAction?: string
}) {
  const page = `/admin/campagnes/${vue.def.id}`
  const def = vue.def
  const { reglages, envois, suivi, envoiChoisi, erreurs } = vue
  const idsEnvois = new Set(envois.map(e => e.id))
  const b = bilan(envois, suivi.filter(s => idsEnvois.has(s.envoiId)))
  const html = construireEmailHtml({
    objet: reglages.objet || 'Aperçu',
    corps: reglages.corps,
    bouton: reglages.bouton,
    piedDePage: pied,
    lienDesinscription: `${SITE_URL}/desinscription`,
    origineImages: '',
    apercu: true,
  })

  return (
    <>
      <Link href="/admin/campagnes" className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-gray-900">
        <ArrowLeft size={16} /> Campagnes
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-96 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold">{reglages.nom}</h2>
            <Pastille actif={reglages.actif} />
          </div>
          <p className="text-sm text-gray-600">
            Chaque jour à {heureTexte(reglages.heure)}, heure de Paris
            {' · '}{reglages.actif && reglages.actifDepuis ? `active depuis le ${date(reglages.actifDepuis)}` : 'en pause'}
            {' · '}expéditeur {EMAIL_EXPEDITEUR.email}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2 pb-4">
          <BoutonTest id={def.id} />
          <form action={basculerCampagne}>
            <input type="hidden" name="id" value={def.id} />
            <BoutonFormulaire className={BOUTON_SECONDAIRE} icone={reglages.actif ? <Pause size={15} /> : <Play size={15} />}>
              {reglages.actif ? 'Mettre en pause' : 'Activer'}
            </BoutonFormulaire>
          </form>
          <Link href={`${page}/modifier`} className={BOUTON_PRINCIPAL}>
            <Pencil size={15} /> Modifier
          </Link>
        </div>
      </div>

      {erreurAction === 'bascule' && (
        <Alerte titre="La campagne n’a pas été modifiée">Réessayez ; le détail est dans le journal du tableau de bord.</Alerte>
      )}
      {erreurs.donnees && <Alerte titre="Données indisponibles">{erreurs.donnees}</Alerte>}

      <ProchainEnvoi vue={vue} maintenant={maintenant} />

      <div className="grid items-start gap-5 lg:grid-cols-5">
        <Carte titre="Qui est relancé" sousTitre="Vérifié pour chaque compte au moment de l’envoi" className="lg:col-span-3">
          <Regles delai={reglages.delaiHeures} heureEnvoi={reglages.heure} />
        </Carte>
        <Carte
          titre="L’email"
          className="lg:col-span-2"
          action={<Link href={`${page}/modifier`} className="text-sm font-semibold text-[#00701c] hover:underline">Modifier</Link>}
        >
          <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-gray-500">De</dt>
            <dd className="min-w-0 wrap-break-word">{EMAIL_EXPEDITEUR.name} · {EMAIL_EXPEDITEUR.email}</dd>
            <dt className="text-gray-500">Objet</dt>
            <dd className="min-w-0 font-semibold wrap-break-word">{reglages.objet}</dd>
          </dl>
          <div className="overflow-hidden rounded-xl border border-gray-100">
            <iframe
              title="Aperçu de l’email"
              srcDoc={html}
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              className="block h-[440px] w-full border-0"
            />
          </div>
        </Carte>
      </div>

      <Resultats b={b} erreurBrevo={erreurs.brevo} />

      <Historique campagne={def.id} envois={envois} suivi={suivi} choisi={envoiChoisi} heureEnvoi={reglages.heure} />

      {envoiChoisi && <Destinataires envoi={envoiChoisi} destinataires={suivi.filter(s => s.envoiId === envoiChoisi.id)} />}
    </>
  )
}

function ProchainEnvoi({ vue, maintenant }: { vue: VueCampagne; maintenant: Date }) {
  const { reglages, prochain, dernierPassage, erreurs } = vue

  if (!reglages.actif) {
    return (
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <div className="flex gap-3.5">
          <div className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-amber-50 text-amber-700">
            <Pause size={20} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold">En pause : aucun envoi prévu</h3>
            <p className="mt-1 text-sm text-gray-600">
              Les comptes validés pendant la pause ne sont pas rattrapés à la reprise. Envoyez-vous un test, puis activez la campagne.
            </p>
          </div>
        </div>
      </section>
    )
  }

  const passage = dernierPassage ? new Date(dernierPassage) : null
  let titre = 'Prochain envoi'
  let texte = ''
  if (prochain) {
    const creneau = new Date(prochain.creneau)
    const relatif = jourRelatif(creneau, maintenant)
    const jour = relatif === jourCourt(creneau) ? jourLong(creneau) : `${relatif.toLowerCase()}, ${jourLong(creneau)}`
    const n = nb(prochain.destinataires.length, 'destinataire')
    titre = prochain.enRetard
      ? `Envoi de ${heure(creneau)} en attente du planificateur · ${n}`
      : `Prochain envoi : ${jour} à ${heure(creneau)} · ${n}`
    const { debut, fin } = prochain.fenetre
    texte = debut === fin
      ? 'Aucun compte visé à ce créneau : le délai vient d’être allongé, la relance reprend au créneau suivant.'
      : `Comptes validés entre ${jourLong(debut)} ${heure(debut)} et ${jourLong(fin)} ${heure(fin)}, toujours sans quittance. `
        + 'La liste est recalculée au moment de l’envoi : un compte qui crée sa quittance d’ici là n’est pas relancé.'
  }

  return (
    <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
      <div className="flex gap-3.5">
        <div className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-green-50 text-[#008020]">
          <Clock size={20} aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold">{titre}</h3>
          {texte && <p className="mt-1 text-sm text-gray-600">{texte}</p>}
        </div>
      </div>

      {erreurs.prochain && <Alerte titre="Prochain envoi incalculable">{erreurs.prochain}</Alerte>}

      {prochain && (prochain.destinataires.length === 0 ? (
        <p className="border-t border-gray-100 pt-3 text-sm text-gray-500">Aucun compte à relancer pour l’instant.</p>
      ) : (
        <ul className="divide-y divide-gray-100 border-t border-gray-100 text-sm">
          {prochain.destinataires.map(d => (
            <li key={d.email} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 py-2.5">
              <span className="min-w-0 font-medium wrap-break-word">{d.email}</span>
              <span className="text-gray-500">validé {quand(d.valideLe)}</span>
            </li>
          ))}
        </ul>
      ))}

      {!passage ? (
        <Alerte titre="Planificateur pas encore branché">
          Aucun appel reçu : une fois le code déployé, exécutez supabase/campagnes-cron.sql dans Supabase (SQL Editor).
        </Alerte>
      ) : maintenant.getTime() - passage.getTime() > PLANIFICATEUR_SILENCIEUX_MS ? (
        <Alerte titre="Planificateur silencieux">
          Dernier appel {jourRelatif(passage, maintenant).toLowerCase()} à {heure(passage)} : vérifiez la tâche « lbq-campagnes » (pg_cron) dans Supabase.
        </Alerte>
      ) : (
        <p className="text-xs text-gray-500">
          Planificateur : dernier passage {jourRelatif(passage, maintenant).toLowerCase()} à {heure(passage)}.
        </p>
      )}
    </section>
  )
}

function Regle({ exclusion = false, children }: { exclusion?: boolean; children: React.ReactNode }) {
  return (
    <li className={`flex items-start gap-2.5 ${exclusion ? 'text-gray-600' : ''}`}>
      {exclusion
        ? <Ban size={18} className="mt-px flex-none text-gray-500" aria-label="Exclusion" />
        : <Check size={18} strokeWidth={2.5} className="mt-px flex-none text-[#008020]" aria-label="Condition" />}
      <span>{children}</span>
    </li>
  )
}

function Regles({ delai, heureEnvoi }: { delai: number; heureEnvoi: number }) {
  const h = heureTexte(heureEnvoi)
  const borne = (24 / (24 + delai)) * 100
  return (
    <>
      <ul className="space-y-2.5 text-sm">
        <Regle>Compte validé : code saisi, bouton de l’email ou connexion Google</Regle>
        <Regle>Validé il y a {delai} à {delai + 24} h</Regle>
        <Regle>Aucune quittance téléchargée ni envoyée</Regle>
        <Regle>Jamais relancé par cette campagne</Regle>
        <Regle exclusion>Exclues : les adresses désinscrites des emails</Regle>
      </ul>
      <div className="mt-5" aria-hidden="true">
        <div className="flex gap-0.5 text-xs">
          <div className="min-w-0 rounded-l-lg bg-green-100 px-3 py-2.5 font-semibold text-green-900" style={{ flexGrow: 1, flexBasis: 0 }}>
            Comptes relancés
          </div>
          <div className="min-w-0 rounded-r-lg bg-gray-100 px-3 py-2.5 text-gray-700" style={{ flexGrow: delai / 24, flexBasis: 0 }}>
            {delai} h pour créer leur quittance seuls
          </div>
        </div>
        <div className="relative mt-1.5 h-4 text-xs text-gray-500">
          <span className="absolute left-0">J-{(delai + 24) / 24}, {h}</span>
          <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${borne}%` }}>J-{delai / 24}, {h}</span>
          <span className="absolute right-0 font-semibold text-gray-900">Envoi J, {h}</span>
        </div>
      </div>
    </>
  )
}

function Resultats({ b, erreurBrevo }: { b: Bilan; erreurBrevo: string | null }) {
  const pct = (n: number | null) => {
    const p = pourcentage(n, b.relances)
    return p === null ? '—' : `${p} %`
  }
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Résultats · 30 derniers jours</h3>
        <p className="text-xs text-gray-500">Ouvertures et clics : statistiques Brevo</p>
      </div>
      {erreurBrevo && <Alerte>{erreurBrevo}</Alerte>}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tuile label="Comptes relancés" valeur={String(b.relances)} detail={`sur ${nb(b.valides, 'compte validé', 'comptes validés')}`} />
        <Tuile label="Ouvertures" valeur={pct(b.ouverts)} detail={b.ouverts === null ? 'indisponibles' : nb(b.ouverts, 'email ouvert', 'emails ouverts')} />
        <Tuile label="Clics" valeur={pct(b.cliques)} detail={b.cliques === null ? 'indisponibles' : `${nb(b.cliques, 'destinataire')} ${b.cliques > 1 ? 'ont' : 'a'} cliqué`} />
        <Tuile label="Quittance créée sous 7 jours" valeur={pct(b.convertis)} detail={nb(b.convertis, 'compte')} accent />
        <Tuile label="Désinscriptions" valeur={String(b.desinscrits)} detail={b.relances ? `${pct(b.desinscrits)} des relancés` : 'aucune relance'} />
      </div>
    </section>
  )
}

function Historique({ campagne, envois, suivi, choisi, heureEnvoi }: {
  campagne: string
  envois: EnvoiCampagne[]
  suivi: SuiviDestinataire[]
  choisi: EnvoiCampagne | null
  heureEnvoi: number
}) {
  const parEnvoi = bilanParEnvoi(suivi)
  const nombre = (n: number | null | undefined) => (n === null ? '—' : String(n ?? 0))
  const entete = 'px-2.5 py-2 text-xs font-medium text-gray-500'
  const th = `${entete} text-right`
  const td = 'px-2.5 py-2.5 text-right'
  return (
    <Carte titre="Historique des envois" sousTitre={`Un envoi par jour à ${heureTexte(heureEnvoi)} · ${HISTORIQUE} derniers envois`}>
      {envois.length === 0 ? (
        <p className="py-4 text-center text-sm text-gray-500">Aucun envoi pour l’instant.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm tabular-nums">
            <thead>
              <tr className="border-b border-gray-200">
                <th scope="col" className={`${entete} text-left`}>Envoi</th>
                <th scope="col" className={th}>Comptes validés</th>
                <th scope="col" className={th}>Déjà une quittance</th>
                <th scope="col" className={th}>Relancés</th>
                <th scope="col" className={th}>Échecs</th>
                <th scope="col" className={th}>Ouverts</th>
                <th scope="col" className={th}>Cliqués</th>
                <th scope="col" className={th}>Quittance créée</th>
              </tr>
            </thead>
            <tbody>
              {envois.slice(0, HISTORIQUE).map(e => {
                const s = parEnvoi.get(e.id)
                const selectionne = choisi?.id === e.id
                return (
                  <tr key={e.id} className={`border-b border-gray-100 last:border-0 ${selectionne ? 'bg-green-50' : ''}`}>
                    <td className="px-2.5 py-2.5 text-left">
                      <Link
                        href={`/admin/campagnes/${campagne}?envoi=${e.id}#destinataires`}
                        aria-current={selectionne ? 'true' : undefined}
                        className="font-medium text-gray-900 hover:text-[#00701c] hover:underline"
                      >
                        {jourCourt(e.planifiePour)}, {heure(e.planifiePour)}
                      </Link>
                      {e.statut === 'en_cours' && <span className="ml-2 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600">en cours</span>}
                      {e.statut === 'erreur' && <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">incomplet</span>}
                    </td>
                    <td className={td} title={e.nbExclus ? `dont ${e.nbExclus} exclu(s) : désinscrits` : undefined}>{e.nbValides}</td>
                    <td className={`${td} text-gray-500`}>{e.nbAvecQuittance}</td>
                    <td className={`${td} font-semibold`}>{e.nbEnvoyes}</td>
                    <td className={td}>
                      {e.nbEchecs
                        ? <span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs font-semibold text-amber-800">{e.nbEchecs}</span>
                        : <span className="text-gray-500">0</span>}
                    </td>
                    <td className={td}>{nombre(s?.ouverts)}</td>
                    <td className={td}>{nombre(s?.cliques)}</td>
                    <td className={`${td} font-semibold text-[#00701c]`}>{s?.convertis ?? 0}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-gray-500">
        Quittance créée : téléchargée ou envoyée dans les 7 jours qui suivent la relance ; les envois récents peuvent encore progresser.
        Les comptes désinscrits sont comptés parmi les comptes validés, sans être relancés.
      </p>
    </Carte>
  )
}

function Puce({ ton = 'neutre', children }: { ton?: 'neutre' | 'succes' | 'alerte'; children: React.ReactNode }) {
  const couleurs = {
    neutre: 'bg-gray-100 text-gray-600',
    succes: 'bg-green-50 text-[#00701c] font-semibold',
    alerte: 'bg-amber-50 text-amber-800 font-semibold',
  }[ton]
  return <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${couleurs}`}>{children}</span>
}

function Destinataires({ envoi, destinataires }: { envoi: EnvoiCampagne; destinataires: SuiviDestinataire[] }) {
  return (
    <Carte
      id="destinataires"
      titre={`Destinataires · envoi du ${jourLong(envoi.planifiePour)}`}
      sousTitre={`Comptes validés entre ${jourLong(envoi.fenetreDebut)} ${heure(envoi.fenetreDebut)} et ${jourLong(envoi.fenetreFin)} ${heure(envoi.fenetreFin)}, sans quittance au moment de l’envoi`}
    >
      {envoi.erreur && <div className="mb-3"><Alerte titre="Envoi incomplet">{envoi.erreur}</Alerte></div>}
      {destinataires.length === 0 ? (
        <p className="py-2 text-sm text-gray-500">Personne à relancer pour ce créneau.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {destinataires.map(d => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-medium wrap-break-word">{d.email}</p>
                <p className="text-xs text-gray-500">validé {quand(d.valideLe)}</p>
                {d.statut === 'echec' && d.erreur && <p className="mt-0.5 text-xs text-red-600 wrap-break-word">{d.erreur}</p>}
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs font-medium">
                {d.statut === 'echec' ? <Puce ton="alerte">Échec</Puce> : d.statut === 'en_cours' ? <Puce>En cours</Puce> : <Puce>Envoyé</Puce>}
                {d.ouvert && <Puce>Ouvert</Puce>}
                {d.clique && <Puce>Cliqué</Puce>}
                {d.quittanceLe && <Puce ton="succes"><Check size={12} strokeWidth={3} aria-hidden="true" />Quittance le {quand(d.quittanceLe)}</Puce>}
                {d.desinscritLe && <Puce>Désinscrit</Puce>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Carte>
  )
}
