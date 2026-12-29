/* conexión con la base. La clave es la pública: lo que se puede leer o escribir lo deciden los permisos de la base */
const URL_ = 'https://ckjimcijbqfsbrmzylpy.supabase.co', KEY = 'sb_publishable_C46ldOcgGJ_Utt4aID3vWw_YE-KeLUd'
export class ApiError extends Error {}
export class NoSession extends Error {}
const req = async (path: string, body: BodyInit | null, head: Record<string, string> = {}, method = 'POST') => {
  const r = await fetch(URL_ + path, { method, headers: { apikey: KEY, 'Content-Type': 'application/json', ...head }, body, signal: AbortSignal.timeout(/^\/(storage|functions)/.test(path) ? 40000 : 12000) }), t = await r.text()
  let d: any = null; try { d = t ? JSON.parse(t) : null } catch { /* respuesta que no es JSON */ }
  return { ok: r.ok, st: r.status, d }
}
/* P0001 son los mensajes que escribimos nosotros, pensados para mostrarse */
const fail = (d: any, st: number): never => { throw d?.code === 'P0001' ? new ApiError(d.message) : d?.code === '42501' ? new ApiError('No tenés permiso para hacer esto.') : typeof d?.error === 'string' ? new ApiError(d.error) : new Error(d?.message || 'Error ' + st) }
export async function rpc<T>(fn: string, body: object = {}): Promise<T> {
  const r = await req('/rest/v1/rpc/' + fn, JSON.stringify(body)); if (!r.ok) fail(r.d, r.st); return r.d as T
}
export const why = (e: unknown) => e instanceof ApiError ? e.message : 'No pudimos conectarnos. Revisá tu conexión y probá de nuevo.'

/* sesión de recintos y administración: entra con un código o un link que llega por mail, sin contraseña */
type Ses = { at: string; rt: string; exp: number }
const SK = 'nocheo-sesion', subs = new Set<() => void>()
let mem: Ses | null = null
const read = (): Ses | null => { try { const s = JSON.parse(localStorage.getItem(SK) || 'null'); return s?.at && s?.rt ? s : null } catch { return mem } }
const keep = (s: Ses | null) => { mem = s; try { if (s) localStorage.setItem(SK, JSON.stringify(s)); else localStorage.removeItem(SK) } catch { /* sin almacenamiento: dura hasta cerrar la página */ } subs.forEach(f => f()) }
export const logged = () => !!read()
export const onSession = (f: () => void) => { const g = (e: StorageEvent) => { if (e.key === SK) f() }; subs.add(f); addEventListener('storage', g); return () => { subs.delete(f); removeEventListener('storage', g) } }
const take = (d: any) => keep({ at: d.access_token, rt: d.refresh_token, exp: Date.now() + (Number(d.expires_in) || 3600) * 1000 })
/* a dónde volver después de tocar el link del mail */
const GO = 'nocheo-ir', back = () => { let h = ''; try { h = localStorage.getItem(GO) || ''; localStorage.removeItem(GO) } catch { /* */ } return /^(comprar-|mis-compras$|mi-)/.test(h) ? h : 'mi-panel' }
export let cobros = ''
/* el link del mail vuelve con la sesión en la dirección: se guarda y se borra de ahí antes de dibujar la página */
export let linkErr = ''
export function fromLink() {
  const u = new URLSearchParams(location.search), to = (h: string) => history.replaceState(null, '', location.pathname + '#' + h)
  if (/^[0-9a-f-]{36}$/.test(u.get('pago') || '')) return to('pago-' + u.get('pago'))
  if (u.has('cobros')) { cobros = u.get('cobros') === 'si' ? 'si' : 'no'; return to('mi-panel') }
  const p = new URLSearchParams(location.hash.slice(1)); if (!p.has('access_token') && !p.has('error_code')) return
  if (p.get('access_token') && p.get('refresh_token')) take(Object.fromEntries(p)); else linkErr = 'Ese link ya se usó o venció. Pedí otro.'
  to(back())
}
const authErr = (d: any, st: number) => { const c = d?.error_code; return new ApiError(st === 429 ? 'Pediste varios mails seguidos. Esperá unos minutos y probá de nuevo.' : c === 'otp_expired' || c === 'mfa_verification_failed' ? 'El código no es correcto o venció.' : c === 'email_address_not_authorized' ? 'Todavía no podemos enviar mails a esa dirección. Escribinos y te damos acceso.' : c === 'email_address_invalid' || c === 'validation_failed' ? 'Revisá el mail.' : 'No pudimos hacerlo. Probá de nuevo en un rato.') }
export async function sendCode(email: string) {
  try { localStorage.setItem(GO, location.hash.slice(1)) } catch { /* */ }
  const r = await req('/auth/v1/otp?redirect_to=' + encodeURIComponent(location.origin + location.pathname), JSON.stringify({ email, create_user: true })); if (!r.ok) throw authErr(r.d, r.st)
}
export async function verify(email: string, token: string) {
  const r = await req('/auth/v1/verify', JSON.stringify({ type: 'email', email, token })); if (!r.ok || !r.d?.access_token) throw authErr(r.d, r.st); linkErr = ''; take(r.d)
}
let busy: Promise<string> | null = null
const renew = () => busy ||= (async () => {
  const s = read(); if (!s) throw new NoSession()
  const r = await req('/auth/v1/token?grant_type=refresh_token', JSON.stringify({ refresh_token: s.rt }))
  if (r.ok && r.d?.access_token) { take(r.d); return r.d.access_token as string }
  if (r.st >= 500 || r.st === 429) throw new Error('Error ' + r.st)
  /* otra pestaña pudo haberla renovado recién */
  const n = read(); if (n && n.rt !== s.rt) return n.at
  keep(null); throw new NoSession()
})().finally(() => { busy = null })
const token = async () => { const s = read(); if (!s) throw new NoSession(); return s.exp - Date.now() < 60000 ? renew() : s.at }
const signed = async (path: string, body: BodyInit | null, head = {}, method = 'POST') => {
  const go = (t: string) => req(path, body, { ...head, Authorization: 'Bearer ' + t }, method); let r = await go(await token())
  if (r.st === 401) r = await go(await renew())
  if (r.st === 401) { keep(null); throw new NoSession() }
  if (!r.ok) { if (path.startsWith('/auth')) throw authErr(r.d, r.st); fail(r.d, r.st) } return r.d
}
/* pagos: el cobro y las devoluciones los hace el servidor */
export const pagos = <T,>(act: string, body: object) => signed('/functions/v1/pagos/' + act, JSON.stringify(body)) as Promise<T>
/* segunda verificación con una app de códigos */
export async function mfa(): Promise<{ id: string; secret?: string; uri?: string }> {
  const fs = ((await signed('/auth/v1/user', null, {}, 'GET')).factors || []) as { id: string; status: string; factor_type: string }[], ok = fs.find(f => f.status === 'verified' && f.factor_type === 'totp'); if (ok) return { id: ok.id }
  for (const f of fs) await signed('/auth/v1/factors/' + f.id, null, {}, 'DELETE')
  const d = await signed('/auth/v1/factors', JSON.stringify({ factor_type: 'totp', friendly_name: 'Nocheo ' + Date.now(), issuer: 'Nocheo' })); return { id: d.id, secret: d.totp.secret, uri: d.totp.uri }
}
export async function mfaCode(id: string, code: string) { const c = await signed(`/auth/v1/factors/${id}/challenge`, '{}'); take(await signed(`/auth/v1/factors/${id}/verify`, JSON.stringify({ challenge_id: c.id, code }))) }
export const my = <T,>(fn: string, body: object = {}) => signed('/rest/v1/rpc/' + fn, JSON.stringify(body)) as Promise<T>
export async function logout() { const s = read(); keep(null); if (s) await req('/auth/v1/logout?scope=local', '{}', { Authorization: 'Bearer ' + s.at }).catch(() => {}) }
export async function upload(venue: string, b: Blob) { const n = `${venue}/${crypto.randomUUID()}.jpg`; await signed('/storage/v1/object/flyers/' + n, b, { 'Content-Type': 'image/jpeg', 'cache-control': 'max-age=31536000' }); return n }
export const flyerUrl = (p: string | null | undefined) => p && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(p) ? `${URL_}/storage/v1/object/public/flyers/${p}` : undefined

export type LiveEvent = { id: string; title: string; category: string; starts_at: string; ends_at: string; min_age: number; description: string; lineup: string[]; flyer_url: string | null; paused: boolean; selling?: boolean; place?: string; address?: string; city?: string
  venue: { id: string; name: string; city: string; area: string; address?: string; fee_bps: number }; tickets: { id: string; name: string; note: string; price: number; state: 'disponible' | 'agotada' | 'proxima'; few_left: number | null }[] }
export type MyTicket = { id: string; name: string; note: string; price: number; capacity: number; sold: number; held: number; after: boolean; gross: number }
export type MyEvent = { id: string; venue_id: string; title: string; category: string; starts_at: string; ends_at: string; min_age: number; description: string; lineup: string[]; flyer_url: string | null; place: string; address: string; city: string; status: 'draft' | 'review' | 'changes' | 'published' | 'paused' | 'cancelled'; review_note: string; tickets: MyTicket[] }
export type MyVenue = { id: string; name: string; kind: string; city: string; area: string; address: string; fee_bps: number; pays?: boolean; role: 'owner' | 'staff'; needs_review: boolean; events: MyEvent[] }
export type MyPanel = { email: string; admin: boolean; mfa?: boolean; venues: MyVenue[] }
export type MyOrder = { id: string; status: 'pending' | 'paid' | 'expired' | 'refund_due' | 'refunded'; total: number; expires_at: string; paid_at: string | null; can_refund: boolean; event: { id: string; title: string; starts_at: string; ends_at: string; flyer_url: string | null; status: string; place: string; address: string; city: string }; items: { name: string; qty: number }[]; tickets: { id: string; type: string; name: string; status: 'valid' | 'used' | 'void' }[] }
export type Buyer = { id: string; name: string; dni: string; type: string; status: 'valid' | 'used' | 'void'; used_at: string | null }
export type Lead = { id: string; name: string; kind: string; city: string; address: string; contact_name: string; phone: string; email: string; instagram: string; size: string; note: string; status: 'new' | 'approved'; created_at: string }
export type AdminPanel = { leads: Lead[]; reviews: (MyEvent & { venue: { name: string; kind: string; city: string; address: string; fee_bps: number }; contact: { name: string | null; phone: string | null; instagram: string | null } })[]; venues: { id: string; name: string; city: string; fee_bps: number; live: number; tickets: number; gross: number; fee: number }[] }
