/* Pagos con Mercado Pago (Checkout Pro, cada recinto cobra con su cuenta y la plataforma recibe su cargo).
   El aviso de Mercado Pago nunca alcanza para emitir entradas: siempre se consulta el pago y se comparan compra, importe, moneda y cuenta. */
export type Env = Record<'SUPABASE_URL' | 'SUPABASE_ANON_KEY' | 'SUPABASE_SERVICE_ROLE_KEY' | 'MP_CLIENT_ID' | 'MP_CLIENT_SECRET' | 'MP_WEBHOOK_SECRET' | 'TOKEN_KEY' | 'SITE_URL', string>
type Order = { id: string; buyer: string; status: string; total: number; fee: number; expires_at: string; payment_ref: string | null; title: string; venue: string; mp_user: string | null; account: { mp_user: string; token: string; refresh: string; expires_at: string } | null; items: { name: string; qty: number; unit: number }[] }
type Pay = { id: number | string; status: string; external_reference: string; transaction_amount: number; currency_id: string; collector_id: number | string; transaction_amount_refunded?: number }
class Bad extends Error { st: number; constructor(m: string, st = 400) { super(m); this.st = st } }
const MP = 'https://api.mercadopago.com', UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, enc = new TextEncoder()
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))), un64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0)), url64 = (b: ArrayBuffer | Uint8Array) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const rnd = (n: number) => url64(crypto.getRandomValues(new Uint8Array(n))), sha = (s: string) => crypto.subtle.digest('SHA-256', enc.encode(s)), id = (x: unknown) => { if (typeof x !== 'string' || !UUID.test(x)) throw new Bad('Pedido inválido'); return x }

export function make(env: Env, net: typeof fetch = fetch) {
  const site = new URL(env.SITE_URL), self = env.SUPABASE_URL + '/functions/v1/pagos', cors = { 'Access-Control-Allow-Origin': site.origin, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST', Vary: 'Origin' }
  const json = (d: unknown, st = 200) => new Response(JSON.stringify(d), { status: st, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  const call = async (fn: string, body: object, auth: string, key: string) => { const r = await net(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: key, Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), t = await r.text(), d = t ? JSON.parse(t) : null; if (!r.ok) throw d?.code === 'P0001' ? new Bad(d.message) : r.status === 401 || d?.code === '42501' ? new Bad('Sin permiso', r.status === 401 ? 401 : 403) : new Error(`${fn}: ${d?.code || r.status}`); return d }
  const srv = (fn: string, body: object) => call(fn, body, 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, env.SUPABASE_SERVICE_ROLE_KEY)
  /* la base valida la sesión: acá no se confía en nada de lo que diga el navegador */
  const user = (req: Request, fn: string, body: object = {}) => { const a = req.headers.get('authorization'); if (!a?.startsWith('Bearer ')) throw new Bad('Sin permiso', 401); return call(fn, body, a, env.SUPABASE_ANON_KEY) }

  const key = crypto.subtle.importKey('raw', un64(env.TOKEN_KEY), 'AES-GCM', false, ['encrypt', 'decrypt'])
  /* cada acceso se cifra atado a su recinto: copiado a otra fila, no abre */
  const lock = async (s: string, v: string) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(v) }, await key, enc.encode(s))) }
  const open = async (s: string, v: string) => { const [iv, d] = s.split('.').map(un64); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(v) }, await key, d)) }
  const mp = async (path: string, token: string, body?: object, idem?: string) => { const r = await net(MP + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...(idem ? { 'X-Idempotency-Key': idem } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(`Mercado Pago ${path.split('?')[0]}: ${r.status}`); return r.json() }
  const grant = async (body: object) => { const r = await net(MP + '/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_id: env.MP_CLIENT_ID, client_secret: env.MP_CLIENT_SECRET, ...body }), signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error('Mercado Pago oauth: ' + r.status); return r.json() }
  const keep = async (v: string, d: any) => srv('mp_save_account', { venue: v, mp_user: String(d.user_id), token: await lock(d.access_token, v), refresh: await lock(d.refresh_token, v), expires_at: new Date(Date.now() + d.expires_in * 1000).toISOString() })
  const token = async (o: Order) => {
    const a = o.account; if (!a) throw new Bad('El lugar todavía no conectó su cuenta de cobro'); if (o.mp_user && a.mp_user !== o.mp_user) throw new Error('la compra es de otra cuenta')
    if (+new Date(a.expires_at) - Date.now() > 20 * 864e5) return open(a.token, o.venue)
    try { const d = await grant({ grant_type: 'refresh_token', refresh_token: await open(a.refresh, o.venue) }); await keep(o.venue, d); return d.access_token as string } catch (e) { if (+new Date(a.expires_at) > Date.now()) return open(a.token, o.venue); throw e }
  }

  const refund = async (oid: string) => { const o: Order = await srv('mp_order', { order_id: oid }); if (o?.status !== 'refund_due' || !o.payment_ref) return; await mp(`/v1/payments/${o.payment_ref}/refunds`, await token(o), {}, 'devolver-' + o.id); await srv('mp_refunded', { order_id: o.id }) }
  /* aplica un pago ya consultado en Mercado Pago */
  const apply = async (o: Order, p: Pay) => {
    if (p.external_reference !== o.id || p.currency_id !== 'ARS' || Math.round(p.transaction_amount * 100) !== o.total || String(p.collector_id) !== o.mp_user) throw new Error('el pago no corresponde a la compra ' + o.id)
    const ref = String(p.id)
    if (p.status === 'approved') {
      if (o.payment_ref && o.payment_ref !== ref) { await mp(`/v1/payments/${ref}/refunds`, await token(o), {}, 'repetido-' + ref); return o.status }
      const st = await srv('confirm_payment', { order_id: o.id, ref, amount: o.total }); if (st === 'refund_due') { await refund(o.id); return 'refunded' } return st
    }
    if (p.status === 'refunded' || p.status === 'charged_back') { await srv('payment_reversed', { order_id: o.id, ref }); return 'refunded' }
    return o.status
  }
  const signed = async (req: Request, u: URL) => {
    const h = Object.fromEntries((req.headers.get('x-signature') || '').split(',').map(x => x.trim().split('=') as [string, string])), did = (u.searchParams.get('data.id') || '').toLowerCase(); if (!h.ts || !/^[0-9a-f]{64}$/.test(h.v1 || '') || !did) return false
    const k = await crypto.subtle.importKey('raw', enc.encode(env.MP_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
    return crypto.subtle.verify('HMAC', k, Uint8Array.from(h.v1.match(/../g)!, x => parseInt(x, 16)), enc.encode(`id:${did};request-id:${req.headers.get('x-request-id')};ts:${h.ts};`))
  }

  const post: Record<string, (req: Request, b: any) => Promise<unknown>> = {
    /* el dueño del lugar empieza a conectar su cuenta */
    connect: async (req, b) => { const v = id(b.venue), u = await user(req, 'owns_venue', { venue: v }), state = rnd(32), ver = rnd(48); await srv('mp_save_state', { venue: v, usr: u, state: url64(await sha(state)), verifier: ver })
      return { url: 'https://auth.mercadopago.com.ar/authorization?' + new URLSearchParams({ client_id: env.MP_CLIENT_ID, response_type: 'code', platform_id: 'mp', state, redirect_uri: self + '/callback', code_challenge: url64(await sha(ver)), code_challenge_method: 'S256' }) } },
    pay: async (req, b) => {
      const oid = id(b.order), u = (await user(req, 'my_orders') as { id: string }[]).some(x => x.id === oid), o: Order = u && await srv('mp_order', { order_id: oid }); if (!o) throw new Bad('No encontramos esa compra', 404)
      if (o.status !== 'pending' || +new Date(o.expires_at) <= Date.now()) throw new Bad('La reserva venció. Elegí las entradas de nuevo.')
      const t = await token(o); await srv('mp_begin', { order_id: o.id, mp_user: o.account!.mp_user }); const back = `${env.SITE_URL}?pago=${o.id}`
      const p = await mp('/checkout/preferences', t, { items: o.items.map((i, n) => ({ id: String(n + 1), title: `${o.title}: ${i.name}`.slice(0, 250), quantity: i.qty, unit_price: i.unit / 100, currency_id: 'ARS', category_id: 'tickets' })), marketplace_fee: o.fee / 100, external_reference: o.id, notification_url: `${self}/webhook?source_news=webhooks&o=${o.id}`, back_urls: { success: back, pending: back, failure: back }, auto_return: 'approved', binary_mode: true, payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }] }, expires: true, expiration_date_to: o.expires_at }, 'pagar-' + o.id)
      if (!String(p.init_point).startsWith('https://www.mercadopago.com')) throw new Error('dirección de pago inesperada'); return { url: p.init_point } },
    /* al volver del pago, por si el aviso todavía no llegó */
    check: async (req, b) => {
      const oid = id(b.order); if (!(await user(req, 'my_orders') as { id: string }[]).some(x => x.id === oid)) throw new Bad('No encontramos esa compra', 404)
      const o: Order = await srv('mp_order', { order_id: oid }); if (!o.mp_user || !['pending', 'expired'].includes(o.status)) return { status: o.status }
      const r = await mp(`/v1/payments/search?external_reference=${oid}&sort=date_created&criteria=desc`, await token(o)), p = (r.results as Pay[]).find(x => x.status === 'approved'); return { status: p ? await apply(o, p) : o.status, rejected: !p && r.results.some((x: Pay) => x.status === 'rejected') } },
    /* devuelve lo que la base ya marcó para devolver, por arrepentimiento o por un evento cancelado */
    refund: async (req, b) => { await user(req, 'my_orders'); const l: string[] = await srv('mp_due', b.all === true ? {} : b.order ? { order_id: id(b.order) } : { event: id(b.event) }); let left = 0; for (const x of l) try { await refund(x) } catch (e) { left++; console.error('devolución', x, (e as Error).message) } return { done: l.length - left, left } }
  }
  return async (req: Request): Promise<Response> => {
    const u = new URL(req.url), act = u.pathname.split('/').pop()!
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
      if (act === 'callback' && req.method === 'GET') {
        const to = (x: string) => new Response(null, { status: 302, headers: { Location: `${env.SITE_URL}?cobros=${x}`, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } }), code = u.searchParams.get('code'), st = u.searchParams.get('state'); if (!code || !st) return to('no')
        try { const s = await srv('mp_take_state', { state: url64(await sha(st)) }); if (!s) return to('no'); await keep(s.venue, await grant({ grant_type: 'authorization_code', code, redirect_uri: self + '/callback', code_verifier: s.verifier })); return to('si') } catch (e) { console.error('conectar', (e as Error).message); return to('no') }
      }
      if (req.method !== 'POST') return json({ error: 'No existe' }, 404)
      if (act === 'webhook') {
        if (!await signed(req, u)) return json({ error: 'Firma inválida' }, 401)
        const n = u.searchParams.get('data.id')!, oid = u.searchParams.get('o') || ''; if (!UUID.test(oid) || !/^\d+$/.test(n) || (u.searchParams.get('type') || 'payment') !== 'payment') return json({ ok: true })
        const o: Order = await srv('mp_order', { order_id: oid }); if (!o?.mp_user) return json({ ok: true })
        await apply(o, await mp('/v1/payments/' + n, await token(o))); return json({ ok: true })
      }
      const f = Object.hasOwn(post, act) ? post[act] : undefined; if (!f) return json({ error: 'No existe' }, 404)
      const t = await req.text(); if (t.length > 2000) throw new Bad('Pedido inválido'); let b; try { b = JSON.parse(t) } catch { throw new Bad('Pedido inválido') } return json(await f(req, b || {}))
    } catch (e) { if (e instanceof Bad) return json({ error: e.message }, e.st); console.error(act, (e as Error).message); return json({ error: 'No pudimos hacerlo. Probá de nuevo en un rato.' }, 500) }
  }
}
