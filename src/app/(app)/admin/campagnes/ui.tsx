import Link from 'next/link'
import { AlertTriangle, Pause, RefreshCw } from 'lucide-react'
import { date, heure } from '@/lib/campagnes/format'
import AdminTabs from '../AdminTabs'

// Briques communes aux pages /admin/campagnes (composants serveur).

export function EnTete({ maintenant, actualiser }: { maintenant: Date; actualiser: string }) {
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Admin</h1>
          <p className="text-xs text-gray-500 mt-0.5">Mis à jour le {date(maintenant)} à {heure(maintenant)} · heure de Paris</p>
        </div>
        <Link
          href={actualiser}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-900 bg-white border border-gray-200 rounded-lg px-3 py-2"
        >
          <RefreshCw size={14} /> Actualiser
        </Link>
      </div>
      <AdminTabs active="campagnes" />
    </div>
  )
}

export function Pastille({ actif }: { actif: boolean }) {
  return actif ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-[#00701c]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#008020]" aria-hidden="true" />
      Active
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
      <Pause size={12} aria-hidden="true" />
      En pause
    </span>
  )
}

export function Carte({ titre, sousTitre, action, id, className = '', children }: {
  titre: string
  sousTitre?: string
  action?: React.ReactNode
  id?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <section id={id} className={`bg-white rounded-2xl border border-gray-100 shadow-sm p-5 ${className}`}>
      <header className="mb-4 flex items-baseline justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-gray-900">{titre}</h3>
          {sousTitre && <p className="text-xs text-gray-500 mt-0.5">{sousTitre}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

export function Tuile({ label, valeur, detail, accent = false }: {
  label: string
  valeur: string
  detail: string
  accent?: boolean
}) {
  return (
    <div className={`rounded-2xl border px-4 py-3.5 ${accent ? 'bg-green-50 border-green-100' : 'bg-white border-gray-100 shadow-sm'}`}>
      <p className={`text-xs ${accent ? 'text-green-900' : 'text-gray-500'}`}>{label}</p>
      <p className={`text-2xl font-bold tabular-nums mt-0.5 ${accent ? 'text-[#00701c]' : 'text-gray-900'}`}>{valeur}</p>
      <p className={`text-xs mt-0.5 ${accent ? 'text-green-900' : 'text-gray-500'}`}>{detail}</p>
    </div>
  )
}

export function Alerte({ titre, children }: { titre?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2.5">
      <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 wrap-break-word">
        {titre && <p className="font-medium">{titre}</p>}
        <div className={titre ? 'mt-0.5' : ''}>{children}</div>
      </div>
    </div>
  )
}
