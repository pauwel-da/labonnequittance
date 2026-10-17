'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { Info, Loader2 } from 'lucide-react'
import {
  EMAIL_EXPEDITEUR,
  MARQUEUR_BOUTON,
  SITE_URL,
  construireEmailHtml,
  lienSur,
  type Contenu,
} from '@/lib/admin-email'
import {
  DELAIS_HEURES,
  erreurValeurs,
  heureTexte,
  type DelaiHeures,
  type ReglagesCampagne,
  type ValeursCampagne,
} from '@/lib/campagnes/definitions'
import { enregistrerCampagne } from '../../actions'
import BoutonTest from '../../BoutonTest'
import { BOUTON_PRINCIPAL } from '../../styles'

const CHAMP = 'w-full min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#008020] focus:border-transparent'
const LIBELLE = 'block text-sm font-medium text-gray-700 mb-1.5'
const AIDE = 'mt-1.5 text-xs text-gray-500'
const HEURES = Array.from({ length: 24 }, (_, h) => h)

export default function CampagneForm({ id, reglages, piedDePage }: {
  id: string
  reglages: ReglagesCampagne
  piedDePage: Contenu
}) {
  const [nom, setNom] = useState(reglages.nom)
  const [actif, setActif] = useState(reglages.actif)
  const [heure, setHeure] = useState(reglages.heure)
  const [delai, setDelai] = useState<DelaiHeures>(reglages.delaiHeures)
  const [objet, setObjet] = useState(reglages.objet)
  const [texte, setTexte] = useState(reglages.corps.contenu)
  const [boutonTexte, setBoutonTexte] = useState(reglages.bouton?.texte ?? '')
  const [boutonUrl, setBoutonUrl] = useState(reglages.bouton?.url ?? '')
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, demarrer] = useTransition()

  const valeurs = (): ValeursCampagne => ({
    nom: nom.trim(),
    actif,
    heure,
    delaiHeures: delai,
    objet: objet.trim(),
    corps: { format: reglages.corps.format, contenu: texte },
    bouton: boutonTexte.trim() || boutonUrl.trim() ? { texte: boutonTexte.trim(), url: boutonUrl.trim() } : null,
  })

  function enregistrer() {
    const v = valeurs()
    const invalide = erreurValeurs(v)
    setErreur(invalide)
    if (invalide) return
    demarrer(async () => {
      // Succès : l'action redirige vers la campagne.
      const r = await enregistrerCampagne(id, v)
      if (r?.error) setErreur(r.error)
    })
  }

  // ── Aperçu (rafraîchi 300 ms après la dernière frappe) ──
  const url = lienSur(boutonUrl)
  const htmlCourant = construireEmailHtml({
    objet: objet.trim() || 'Aperçu',
    corps: { format: reglages.corps.format, contenu: texte },
    bouton: boutonTexte.trim() && url ? { texte: boutonTexte.trim(), url } : null,
    piedDePage,
    lienDesinscription: `${SITE_URL}/desinscription`,
    origineImages: '',
    apercu: true,
  })
  const [htmlApercu, setHtmlApercu] = useState(htmlCourant)
  useEffect(() => {
    const t = setTimeout(() => setHtmlApercu(htmlCourant), 300)
    return () => clearTimeout(t)
  }, [htmlCourant])
  const iframe = useRef<HTMLIFrameElement>(null)
  const [hauteur, setHauteur] = useState(640)
  function mesurer() {
    const doc = iframe.current?.contentDocument
    // Hauteur du contenu (celle du document ne descend jamais sous la hauteur de l'iframe).
    if (doc?.body) setHauteur(Math.max(200, doc.body.scrollHeight))
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
          <h3 className="text-sm font-semibold text-gray-900">Envoi</h3>

          <div>
            <label htmlFor="campagne-nom" className={LIBELLE}>Nom de la campagne</label>
            <input id="campagne-nom" type="text" value={nom} onChange={e => setNom(e.target.value)} maxLength={120} className={CHAMP} />
          </div>

          <div className="flex flex-wrap gap-4">
            <div className="flex-1 basis-36">
              <label htmlFor="campagne-heure" className={LIBELLE}>Heure d’envoi</label>
              <select id="campagne-heure" value={heure} onChange={e => setHeure(Number(e.target.value))} className={CHAMP}>
                {HEURES.map(h => <option key={h} value={h}>{heureTexte(h)}</option>)}
              </select>
              <p className={AIDE}>Tous les jours, heure de Paris</p>
            </div>
            <fieldset className="min-w-0 flex-2 basis-60">
              <legend className={LIBELLE}>Délai après la validation du compte</legend>
              <div className="inline-flex gap-1 rounded-xl bg-gray-100 p-1">
                {DELAIS_HEURES.map(d => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={delai === d}
                    onClick={() => setDelai(d)}
                    className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition-colors ${
                      delai === d ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    {d} h
                  </button>
                ))}
              </div>
              <p className={AIDE}>Relance envoyée {delai} à {delai + 24} h après la validation</p>
            </fieldset>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-gray-100 bg-gray-50 px-3 py-2.5 text-xs text-gray-600">
            <Info size={16} className="mt-px flex-none" aria-hidden="true" />
            <span>
              Cible : comptes validés il y a {delai} à {delai + 24} h, sans quittance téléchargée ni envoyée, jamais relancés par
              cette campagne. Les adresses désinscrites sont exclues.
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={actif}
              aria-labelledby="campagne-actif"
              onClick={() => setActif(a => !a)}
              className={`relative h-6.5 w-11 flex-none rounded-full transition-colors ${actif ? 'bg-[#008020]' : 'bg-gray-300'}`}
            >
              <span className={`absolute top-0.75 h-5 w-5 rounded-full bg-white shadow transition-all ${actif ? 'left-5.25' : 'left-0.75'}`} />
            </button>
            <div>
              <p id="campagne-actif" className="text-sm font-medium text-gray-900">Campagne active</p>
              <p className="text-xs text-gray-500">{actif ? `Envoi chaque jour à ${heureTexte(heure)}` : 'Désactivée, aucun envoi n’a lieu'}</p>
            </div>
          </div>
        </section>

        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
          <h3 className="text-sm font-semibold text-gray-900">Email</h3>

          <div>
            <label htmlFor="campagne-objet" className={LIBELLE}>Objet</label>
            <input id="campagne-objet" type="text" value={objet} onChange={e => setObjet(e.target.value)} maxLength={200} className={CHAMP} />
          </div>

          <div>
            <label htmlFor="campagne-texte" className={LIBELLE}>{reglages.corps.format === 'html' ? 'HTML' : 'Texte'}</label>
            <textarea
              id="campagne-texte"
              value={texte}
              onChange={e => setTexte(e.target.value)}
              rows={14}
              className={`${CHAMP} resize-y leading-relaxed`}
            />
            <p className={AIDE}>
              {MARQUEUR_BOUTON} place le bouton dans le texte. Ligne vide entre deux paragraphes, **gras**, [texte](https://…) et
              listes « - » comme dans l’onglet Emails.
            </p>
          </div>

          <div className="flex flex-wrap gap-4">
            <div className="min-w-0 flex-1 basis-52">
              <label htmlFor="campagne-bouton" className={LIBELLE}>Texte du bouton</label>
              <input id="campagne-bouton" type="text" value={boutonTexte} onChange={e => setBoutonTexte(e.target.value)} maxLength={80} className={CHAMP} />
            </div>
            <div className="min-w-0 flex-1 basis-52">
              <label htmlFor="campagne-lien" className={LIBELLE}>Lien du bouton</label>
              <input
                id="campagne-lien"
                type="url"
                inputMode="url"
                value={boutonUrl}
                onChange={e => setBoutonUrl(e.target.value)}
                placeholder="https://labonnequittance.fr/…"
                className={CHAMP}
              />
            </div>
          </div>
          <p className="text-xs text-gray-500">
            Sans texte ni lien, l’email part sans bouton. Le pied de page et le lien de désinscription sont ajoutés automatiquement,
            comme dans l’onglet Emails.
          </p>
        </section>

        {erreur && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>
        )}

        <div className="flex flex-wrap items-start gap-2 pb-4">
          <BoutonTest id={id} valeurs={valeurs} libelle="Envoyer un test à moi" />
          <div className="flex-1" />
          <Link
            href={`/admin/campagnes/${id}`}
            className="inline-flex min-h-11 items-center rounded-xl px-3.5 text-sm font-medium text-gray-600 hover:text-gray-900"
          >
            Annuler
          </Link>
          <button type="button" onClick={enregistrer} disabled={enCours} className={BOUTON_PRINCIPAL}>
            {enCours && <Loader2 size={15} className="animate-spin" />}
            Enregistrer
          </button>
        </div>
      </div>

      <aside className="min-w-0 space-y-2.5 lg:sticky lg:top-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-gray-600">Aperçu</p>
        <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-b border-gray-100 px-4 py-3 text-sm">
            <dt className="text-gray-500">De</dt>
            <dd className="min-w-0 wrap-break-word">{EMAIL_EXPEDITEUR.name} &lt;{EMAIL_EXPEDITEUR.email}&gt;</dd>
            <dt className="text-gray-500">Objet</dt>
            <dd className="min-w-0 font-semibold wrap-break-word">{objet.trim() || '(sans objet)'}</dd>
          </dl>
          <iframe
            ref={iframe}
            title="Aperçu de l’email"
            srcDoc={htmlApercu}
            onLoad={mesurer}
            sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
            style={{ height: hauteur }}
            className="block w-full border-0"
          />
        </div>
      </aside>
    </div>
  )
}
