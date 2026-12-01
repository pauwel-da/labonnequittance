import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from './admin'
import type { ListeEmails } from './admin-email'
import { LMNP_BIENS_CLICK_ID, PROMO_LMNP } from './promo-config'
import { SERVICE_CATEGORIES } from './services-config'

// ── Types ─────────────────────────────────────────────────────────────────────

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }

export interface UserOverview {
  userId: string
  email: string
  createdAt: string
  lastSignInAt: string | null
  profilComplet: boolean
  optinMarketing: boolean
  optinRappelMensuel: boolean
  nbBiens: number
  nbLocataires: number
  nbQuittances: number
  lastQuittanceAt: string | null
}

export interface DailyPoint { day: string; inscrits: number; quittances: number }
export interface MonthlyPoint { month: string; actifs: number; quittances: number }
export interface RappelStat { periode: string; envoyes: number; convertis: number; lastSentAt: string | null }

export type ActionKey = 'telecharge' | 'envoye' | 'visionne' | 'caf'
export type ActionCounts = Record<ActionKey, number>

export interface TrialDrafts {
  count: number
  recent: { id: string; email: string; createdAt: string | null }[]
}

export interface AdminEvent {
  id: number
  createdAt: string
  level: 'error' | 'warning' | 'info'
  source: string
  message: string
  userId: string | null
  meta: unknown
}

export interface PromoStats {
  shown: number
  closed: number
  discover: number
  notify: number
  /** Clics « Découvrir » et « Me prévenir en janvier », du plus récent au plus ancien (email résolu côté page via la liste des utilisateurs). */
  discoverList: PromoClick[]
  notifyList: PromoClick[]
}

export interface PromoClick { userId: string; at: string }

/** Clics sur les services de /services (supabase/services.sql), par id de service. */
export interface ServiceStats {
  byService: Record<string, ServiceClicks>
}
export interface ServiceClicks {
  total: number
  last7d: number
  /** Un utilisateur par ligne, dernier clic en premier. */
  users: { userId: string; clicks: number; lastAt: string }[]
}

/** Origines des clics vers LMNP Simple. */
export const LMNP_SOURCES = ['popup', 'services', 'biens'] as const
export type LmnpSource = (typeof LMNP_SOURCES)[number]

/** Clics vers LMNP Simple, toutes origines (voir lmnpClicks). */
export interface LmnpClicks {
  /** Par origine ; null si sa table est indisponible. Popup : seul le premier clic de chacun est gardé. */
  bySource: Record<LmnpSource, { clicks: number; users: number } | null>
  /** Un utilisateur par ligne, dernier clic en premier, avec ses clics par origine. */
  users: { userId: string; lastAt: string; clicks: Partial<Record<LmnpSource, number>> }[]
}

/** Clics vers un partenaire : sa carte de /services et les bandeaux de ses offres (voir partnerClicks). */
export interface PartnerClicks {
  /** Par origine : la carte /services (id du service), puis chaque offre temporaire (id de l'offre). */
  sources: { id: string; label: string; short: string; clicks: number; users: number }[]
  /** Clics des 7 derniers jours, toutes origines. */
  last7d: number
  /** Un utilisateur par ligne, dernier clic en premier, avec ses clics par id d'origine. */
  users: { userId: string; lastAt: string; clicks: Record<string, number> }[]
}

export interface AdminData {
  /** ISO — instant de génération (heure serveur). */
  generatedAt: string
  users: Result<UserOverview[]>
  daily: Result<DailyPoint[]>
  monthly: Result<MonthlyPoint[]>
  rappels: Result<RappelStat[]>
  actions: Result<{ total: ActionCounts; today: ActionCounts }>
  trialDrafts: Result<TrialDrafts>
  events: Result<AdminEvent[]>
  promo: Result<PromoStats>
  services: Result<ServiceStats>
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function safe<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

// PostgREST plafonne les réponses (1000 lignes par défaut) : on pagine.
async function rpcAll<T>(client: SupabaseClient, fn: string, args?: Record<string, unknown>): Promise<T[]> {
  const PAGE = 1000
  const all: T[] = []
  let from = 0
  for (;;) {
    const { data, error } = await client.rpc(fn, args).range(from, from + PAGE - 1)
    if (error) throw new Error(`${fn} : ${error.message}`)
    const rows = (data ?? []) as T[]
    all.push(...rows)
    if (rows.length < PAGE) break
    from += PAGE
  }
  return all
}

function emptyCounts(): ActionCounts {
  return { telecharge: 0, envoye: 0, visionne: 0, caf: 0 }
}

// ── Requêtes ──────────────────────────────────────────────────────────────────

async function fetchUsers(client: SupabaseClient): Promise<UserOverview[]> {
  type Row = {
    user_id: string; email: string; created_at: string; last_sign_in_at: string | null
    profil_complet: boolean; optin_marketing: boolean; optin_rappel_mensuel: boolean
    nb_biens: number | string; nb_locataires: number | string; nb_quittances: number | string
    last_quittance_at: string | null
  }
  const rows = await rpcAll<Row>(client, 'admin_users_overview')
  return rows.map(r => ({
    userId: r.user_id,
    email: r.email ?? '',
    createdAt: r.created_at,
    lastSignInAt: r.last_sign_in_at,
    profilComplet: !!r.profil_complet,
    optinMarketing: !!r.optin_marketing,
    optinRappelMensuel: r.optin_rappel_mensuel !== false,
    nbBiens: Number(r.nb_biens),
    nbLocataires: Number(r.nb_locataires),
    nbQuittances: Number(r.nb_quittances),
    lastQuittanceAt: r.last_quittance_at,
  }))
}

async function fetchDaily(client: SupabaseClient, days: number): Promise<DailyPoint[]> {
  const { data, error } = await client.rpc('admin_daily_series', { days })
  if (error) throw new Error(`admin_daily_series : ${error.message}`)
  return (data ?? []).map((r: { day: string; inscrits: number | string; quittances: number | string }) => ({
    day: r.day,
    inscrits: Number(r.inscrits),
    quittances: Number(r.quittances),
  }))
}

async function fetchMonthly(client: SupabaseClient, months: number): Promise<MonthlyPoint[]> {
  const { data, error } = await client.rpc('admin_monthly_actives', { months })
  if (error) throw new Error(`admin_monthly_actives : ${error.message}`)
  return (data ?? []).map((r: { month: string; actifs: number | string; quittances: number | string }) => ({
    month: r.month,
    actifs: Number(r.actifs),
    quittances: Number(r.quittances),
  }))
}

async function fetchRappels(client: SupabaseClient): Promise<RappelStat[]> {
  const { data, error } = await client.rpc('admin_rappel_stats')
  if (error) throw new Error(`admin_rappel_stats : ${error.message}`)
  return (data ?? []).map((r: { periode: string; envoyes: number | string; convertis: number | string; last_sent_at: string | null }) => ({
    periode: r.periode,
    envoyes: Number(r.envoyes),
    convertis: Number(r.convertis),
    lastSentAt: r.last_sent_at,
  }))
}

// Réutilise les RPC déjà en place (ex-route /api/admin/stats).
async function fetchActions(client: SupabaseClient): Promise<{ total: ActionCounts; today: ActionCounts }> {
  const [{ data: totalRows, error: e1 }, { data: todayRows, error: e2 }] = await Promise.all([
    client.rpc('get_quittance_stats'),
    client.rpc('get_quittance_stats_today'),
  ])
  if (e1) throw new Error(`get_quittance_stats : ${e1.message}`)
  if (e2) throw new Error(`get_quittance_stats_today : ${e2.message}`)
  const total = emptyCounts()
  const today = emptyCounts()
  for (const row of (totalRows ?? []) as { action: string; count: number | string }[]) {
    if (row.action in total) total[row.action as ActionKey] = Number(row.count)
  }
  for (const row of (todayRows ?? []) as { action: string; count: number | string }[]) {
    if (row.action in today) today[row.action as ActionKey] = Number(row.count)
  }
  return { total, today }
}

async function fetchTrialDrafts(client: SupabaseClient): Promise<TrialDrafts> {
  const { data, error, count } = await client
    .from('trial_drafts')
    .select('id, email, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .limit(10)
  if (error) throw new Error(`trial_drafts : ${error.message}`)
  return {
    count: count ?? 0,
    recent: (data ?? []).map(r => ({ id: String(r.id), email: r.email, createdAt: r.created_at ?? null })),
  }
}

async function fetchEvents(client: SupabaseClient, limit: number): Promise<AdminEvent[]> {
  const { data, error } = await client
    .from('admin_events')
    .select('id, created_at, level, source, message, user_id, meta')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw new Error(`admin_events : ${error.message}`)
  return (data ?? []).map(r => ({
    id: Number(r.id),
    createdAt: r.created_at,
    level: r.level,
    source: r.source,
    message: r.message,
    userId: r.user_id,
    meta: r.meta,
  }))
}

// Popup LMNP Simple du dashboard (supabase/promo.sql).
async function fetchPromo(client: SupabaseClient): Promise<PromoStats> {
  // Les comptages « head » ne remontent pas toujours l'absence de table :
  // on vérifie d'abord que la campagne existe.
  const campaign = await client.from('promo_campaigns').select('id').eq('id', PROMO_LMNP.id).maybeSingle()
  if (campaign.error || !campaign.data) {
    throw new Error(`promo_campaigns : ${campaign.error?.message ?? 'campagne absente'} (supabase/promo.sql exécuté ?)`)
  }
  const count = () => client
    .from('promo_campaign_views')
    .select('user_id', { count: 'exact', head: true })
    .eq('campaign_id', PROMO_LMNP.id)
  // Qui a cliqué, et quand (colonne d'horodatage du clic)
  const clicks = async (column: 'discover_clicked_at' | 'notify_optin_at'): Promise<PromoClick[]> => {
    const { data, error } = await client
      .from('promo_campaign_views')
      .select(`user_id, ${column}`)
      .eq('campaign_id', PROMO_LMNP.id)
      .not(column, 'is', null)
      .order(column, { ascending: false })
    if (error) throw new Error(`promo_campaign_views : ${error.message} (supabase/promo.sql exécuté ?)`)
    return ((data ?? []) as unknown as Record<string, unknown>[]).map(r => ({ userId: String(r.user_id), at: String(r[column]) }))
  }
  const [shown, closed, discover, notify, discoverList, notifyList] = await Promise.all([
    count(),
    count().not('closed_at', 'is', null),
    count().not('discover_clicked_at', 'is', null),
    count().not('notify_optin_at', 'is', null),
    clicks('discover_clicked_at'),
    clicks('notify_optin_at'),
  ])
  const error = shown.error ?? closed.error ?? discover.error ?? notify.error
  if (error) throw new Error(`promo_campaign_views : ${error.message} (supabase/promo.sql exécuté ?)`)
  return {
    shown: shown.count ?? 0,
    closed: closed.count ?? 0,
    discover: discover.count ?? 0,
    notify: notify.count ?? 0,
    discoverList,
    notifyList,
  }
}

// Clics vers les services partenaires (supabase/services.sql).
async function fetchServices(client: SupabaseClient): Promise<ServiceStats> {
  const { data, error } = await client
    .from('service_clicks')
    .select('user_id, service_id, clicked_at')
    .order('clicked_at', { ascending: false })
    .limit(5000)
  if (error) throw new Error(`service_clicks : ${error.message} (supabase/services.sql exécuté ?)`)

  const d7 = Date.now() - 7 * 86400_000
  const byService: Record<string, ServiceClicks> = {}
  const perUser: Record<string, Map<string, { clicks: number; lastAt: string }>> = {}
  for (const r of data ?? []) {
    const sid = String(r.service_id)
    const stats = (byService[sid] ??= { total: 0, last7d: 0, users: [] })
    stats.total += 1
    if (Date.parse(r.clicked_at) >= d7) stats.last7d += 1
    const users = (perUser[sid] ??= new Map())
    const u = users.get(r.user_id)
    // Lignes triées du plus récent au plus ancien : le premier vu est le dernier clic.
    if (u) u.clicks += 1
    else users.set(r.user_id, { clicks: 1, lastAt: r.clicked_at })
  }
  for (const [sid, users] of Object.entries(perUser)) {
    byService[sid].users = [...users].map(([userId, u]) => ({ userId, ...u }))
  }
  return { byService }
}

/**
 * Regroupe les clics vers LMNP Simple : bouton « Découvrir » de la popup
 * (promo_campaign_views), carte de /services et lien de /biens (service_clicks).
 * Une source absente (table manquante) compte pour null et n'empêche pas les autres.
 */
export function lmnpClicks(promo: PromoStats | null, services: ServiceStats | null): LmnpClicks {
  const rows: Record<LmnpSource, { userId: string; clicks: number; lastAt: string }[] | null> = {
    popup: promo ? promo.discoverList.map(c => ({ userId: c.userId, clicks: 1, lastAt: c.at })) : null,
    services: services ? services.byService['lmnp-simple']?.users ?? [] : null,
    biens: services ? services.byService[LMNP_BIENS_CLICK_ID]?.users ?? [] : null,
  }
  const bySource = {} as LmnpClicks['bySource']
  const perUser = new Map<string, LmnpClicks['users'][number]>()
  for (const source of LMNP_SOURCES) {
    const list = rows[source]
    bySource[source] = list && { clicks: list.reduce((s, r) => s + r.clicks, 0), users: list.length }
    for (const r of list ?? []) {
      const u = perUser.get(r.userId)
      if (!u) perUser.set(r.userId, { userId: r.userId, lastAt: r.lastAt, clicks: { [source]: r.clicks } })
      else {
        u.clicks[source] = r.clicks
        if (Date.parse(r.lastAt) > Date.parse(u.lastAt)) u.lastAt = r.lastAt
      }
    }
  }
  const users = [...perUser.values()].sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt))
  return { bySource, users }
}

/**
 * Regroupe les clics vers un partenaire (service_clicks) : bouton de sa carte
 * /services et bandeaux de ses offres temporaires du tableau de bord
 * (src/lib/services-config.ts), offres terminées comprises.
 */
export function partnerClicks(services: ServiceStats, serviceId: string): PartnerClicks {
  const service = SERVICE_CATEGORIES.flatMap(c => c.offers).find(o => o.id === serviceId)
  const origins = [
    { id: serviceId, label: 'Page /services', short: 'services' },
    ...(service?.offres ?? []).map(o => ({ id: o.id, label: `Bandeau « ${o.etiquette} »`, short: o.etiquette.toLowerCase() })),
  ]
  let last7d = 0
  const perUser = new Map<string, PartnerClicks['users'][number]>()
  const sources = origins.map(origin => {
    const stats = services.byService[origin.id] ?? { total: 0, last7d: 0, users: [] }
    last7d += stats.last7d
    for (const r of stats.users) {
      const u = perUser.get(r.userId)
      if (!u) perUser.set(r.userId, { userId: r.userId, lastAt: r.lastAt, clicks: { [origin.id]: r.clicks } })
      else {
        u.clicks[origin.id] = r.clicks
        if (Date.parse(r.lastAt) > Date.parse(u.lastAt)) u.lastAt = r.lastAt
      }
    }
    return { ...origin, clicks: stats.total, users: stats.users.length }
  })
  const users = [...perUser.values()].sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt))
  return { sources, last7d, users }
}

// ── Point d'entrée ────────────────────────────────────────────────────────────

/**
 * Charge toutes les données de la page /admin. Chaque bloc est indépendant :
 * si une RPC manque (SQL pas encore exécuté), seule sa section affiche l'erreur.
 */
export async function getAdminData(): Promise<AdminData> {
  const client = createAdminClient()
  const [users, daily, monthly, rappels, actions, trialDrafts, events, promo, services] = await Promise.all([
    safe(() => fetchUsers(client)),
    safe(() => fetchDaily(client, 30)),
    safe(() => fetchMonthly(client, 6)),
    safe(() => fetchRappels(client)),
    safe(() => fetchActions(client)),
    safe(() => fetchTrialDrafts(client)),
    safe(() => fetchEvents(client, 50)),
    safe(() => fetchPromo(client)),
    safe(() => fetchServices(client)),
  ])
  return { generatedAt: new Date().toISOString(), users, daily, monthly, rappels, actions, trialDrafts, events, promo, services }
}

/**
 * Listes d'emails du tableau de bord (clics du popup LMNP, clics LMNP Simple, clics Cautioneo),
 * proposées comme destinataires dans /admin/emails. Une liste dont la table
 * manque reste vide plutôt que de bloquer les autres.
 */
export async function getListesEmails(): Promise<Result<ListeEmails[]>> {
  return safe(async () => {
    const client = createAdminClient()
    const [users, promo, services] = await Promise.all([
      fetchUsers(client),
      fetchPromo(client).catch(() => null),
      fetchServices(client).catch(() => null),
    ])
    const emailById = new Map(users.map(u => [u.userId, u.email]))
    const emails = (userIds: string[]) => [...new Set(userIds.map(id => emailById.get(id)).filter((e): e is string => !!e))]
    return [
      { id: 'janvier', label: '« Me prévenir en janvier »', emails: emails((promo?.notifyList ?? []).map(c => c.userId)) },
      { id: 'decouvrir', label: 'Clics « Découvrir »', emails: emails((promo?.discoverList ?? []).map(c => c.userId)) },
      { id: 'lmnp', label: 'Clics LMNP Simple (toutes origines)', emails: emails(lmnpClicks(promo, services).users.map(u => u.userId)) },
      { id: 'cautioneo', label: 'Clics Cautioneo (/services et offres)', emails: emails(services ? partnerClicks(services, 'cautioneo').users.map(u => u.userId) : []) },
    ]
  })
}
