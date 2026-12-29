import { useSyncExternalStore } from 'react'
import { flyerUrl, rpc, type LiveEvent } from './api'
export type Tk = { id?: string; n: string; p: number; cap: number; sold: number; o?: string; after?: boolean }
export type Ev = { id: string; t: string; cat: string; v: string; d: string; h: string; end: string; img?: string; bg?: number; age: number; desc: string; line: string[]; tk: Tk[]; live?: boolean; selling?: boolean }
export type Venue = { id: string; n: string; b: string; c: string; a?: string; m?: string; ok?: boolean; k?: string; who?: string; ph?: string; ig?: string; size?: string; note?: string; by?: string }
export type Item = { i: number; n: string; p: number; f: number; code: string; to?: { n: string; m: string }; rs?: number; gone?: boolean; r?: boolean }
export type Order = { id: string; ts: number; ev: Ev; vn: string; vc: string; items: Item[]; buyer: { n: string; m: string; d: string }; off?: boolean; guest?: boolean; rr?: string; promo?: string; moved?: boolean }
export type Promo = { id: string; v: string; ev: string; code: string; pct: number; max: number; used: number }
export type Rr = { id: string; v: string; n: string; pct: number; n0: number; g0: number }
export type Wait = { ev: string; i: number; m: string; ts: number }
export type DraftTk = { n: string; p: string; cap: string; sold?: number; after?: boolean }
export type Draft = Omit<Ev, 'id' | 'v' | 'tk' | 'line'> & { line: string; tk: DraftTk[]; edit?: string }
type State = { extra: Ev[]; venues: Venue[]; fee: Record<string, number>; orders: Order[]; used: Record<string, number>; paused: Record<string, boolean>; own: string; edit: Record<string, Partial<Ev>>; dead: Record<string, boolean>; voided: Record<string, string>; promos: Promo[]; rrs: Rr[]; wait: Wait[]; fav: string[]; rsSold: string[]; hold: Record<string, 'rev' | 'fix'> }
type Temp = { cart: { ev: string; q: number[]; until: number; rs?: string; promo?: string } | null; ref: string; buyer: { n: string; m: string; d: string; b?: string }; draft: Draft | null }

export const money = (n: number) => '$' + Math.round(n).toLocaleString('es-AR')
export const num = (n: number) => n.toLocaleString('es-AR')
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const day = (n: number) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d }
const next = (wd: number, wk = 0) => iso(day((wd - new Date().getDay() + 7) % 7 + wk * 7))
const DS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'], MS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const at0 = (s: string) => new Date(s + 'T12:00')
export const fdate = (s: string) => { const d = at0(s); return `${DS[d.getDay()]} ${d.getDate()} ${MS[d.getMonth()]}` }
export const tag = (s: string) => s === iso(day(0)) ? 'Hoy' : s === iso(day(1)) ? 'Mañana' : fdate(s)
export const at = (e: { d: string; h: string }) => new Date(`${e.d}T${e.h}:00`).getTime()
export const code = (n: number) => Array.from({ length: n }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('')
export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
export const CATS: Record<string, string> = { boliche: 'Boliches', fiesta: 'Fiestas', recital: 'Recitales', otro: 'Otros' }
export const FEE = 12

const VEN: Venue[] = [
  { id: 'violeta', n: 'Sótano Violeta', b: 'Palermo', c: 'Buenos Aires' }, { id: 'nube', n: 'Terraza Nube', b: 'Costanera', c: 'Buenos Aires' },
  { id: 'lumbre', n: 'Teatro Lumbre', b: 'Almagro', c: 'Buenos Aires' }, { id: 'marea', n: 'Galpón Marea', b: 'Puerto', c: 'Mar del Plata' },
  { id: 'cometa', n: 'Patio Cometa', b: 'Güemes', c: 'Córdoba' }, { id: 'ribera', n: 'Sala Ribera Norte', b: 'Pichincha', c: 'Rosario' }]
const E = (id: string, t: string, cat: string, v: string, d: string, h: string, end: string, age: number, line: string[], desc: string, tk: [string, number, number, number, string?][]): Ev =>
  ({ id, t, cat, v, d, h, end, age, line, desc, img: `./flyers/${id}.jpg`, tk: tk.map(([n, p, cap, sold, o]) => ({ n, p, cap, sold, o, after: n === 'Última tanda' || undefined })) })
const EVS: Ev[] = [
  E('noche-iman', 'Noche Imán', 'boliche', 'violeta', next(5), '23:59', '07:00', 18, ['Vera Lunes', 'Mateo Ruido', 'Cinta Negra'], 'Techno y house hasta que salga el sol, en un sótano con sonido cuadrafónico y dos barras. La pista abre a medianoche.', [['Early bird', 15000, 200, 200, 'Acceso general'], ['General', 19000, 350, 214, 'Acceso general'], ['Última tanda', 23000, 100, 0, 'Acceso general'], ['Mesa para 4', 96000, 12, 7, 'Una botella y acceso sin fila']]),
  E('fiesta-pomelo', 'Fiesta Pomelo', 'fiesta', 'nube', next(6), '18:00', '01:00', 18, ['Doble Cítrico', 'Ana Vinilo'], 'Empieza con sol y termina de noche. Disco, funk y tragos cítricos en una terraza con vista al río.', [['Entrada temprana', 12000, 150, 121, 'Ingreso antes de las 20:00'], ['General', 17000, 300, 96, 'Ingreso a cualquier hora']]),
  E('domingos-raros', 'Los Domingos Raros', 'recital', 'lumbre', next(0), '20:30', '23:00', 0, ['Los Domingos Raros', 'Telón (apertura)'], 'Presentan su segundo disco de punta a punta, con cuerdas en vivo y proyecciones.', [['Campo', 22000, 400, 265, 'De pie'], ['Platea', 31000, 180, 102, 'Asiento sin numerar']]),
  E('cumbia-electrica', 'Cumbia Eléctrica', 'fiesta', 'cometa', next(5), '22:00', '05:00', 18, ['Sonido Farol', 'La Tía Synth'], 'Cumbia, sintetizadores y patio al aire libre. Hay clase de baile para romper el hielo a las 22:30.', [['General', 11000, 260, 143, 'Acceso general'], ['Pack de 3', 28500, 60, 31, 'Tres ingresos en grupo']]),
  E('perreo-astral', 'Perreo Astral', 'boliche', 'violeta', iso(day(0)), '23:30', '06:00', 18, ['DJ Meteorito', 'Luna Baja'], 'Reggaetón viejo, reggaetón nuevo y nada en el medio.', [['General', 14000, 300, 171, 'Acceso general'], ['VIP', 26000, 40, 28, 'Barra aparte y acceso sin fila']]),
  E('trasnoche', 'Risa de Trasnoche', 'otro', 'lumbre', iso(day(1)), '22:30', '00:30', 16, ['Seis comediantes', 'Micrófono abierto'], 'Seis comediantes, diez minutos cada uno y micrófono abierto al final.', [['Platea', 13000, 180, 88, 'Asiento sin numerar']]),
  E('marea-alta', 'Marea Alta', 'boliche', 'marea', next(6), '23:59', '07:00', 18, ['Olas Negras', 'Bruno Sal', 'Faro'], 'House melódico frente al puerto. Hay micros de vuelta al centro desde las 4:00.', [['General', 18000, 500, 322, 'Acceso general'], ['Backstage', 42000, 60, 38, 'Barra aparte y vista al escenario']]),
  E('furia-mansa', 'Furia Mansa', 'recital', 'ribera', next(6, 1), '21:00', '23:30', 0, ['Furia Mansa'], 'Rock de guitarras grandes y letras chiquitas. Banda invitada a confirmar.', [['Campo', 20000, 350, 119, 'De pie']]),
  E('baile-2000', 'Baile del 2000', 'fiesta', 'cometa', next(6, 1), '23:00', '05:30', 18, ['DJ Discman', 'Miss Zapping'], 'Pop latino, dance y el tema que bailaste en tu fiesta de quince.', [['Early bird', 9000, 120, 120, 'Acceso general'], ['General', 12500, 300, 77, 'Acceso general']]),
  E('feria-magnetica', 'Feria Magnética', 'otro', 'nube', next(0, 1), '14:00', '21:00', 0, ['Sets de vinilo', '30 feriantes'], 'Vinilos, fanzines, cerámica y tres sets tranquilos para una tarde larga.', [['Entrada libre', 0, 600, 204, 'Reservá tu lugar sin costo']]),
  E('sala-abierta', 'Vermut Sonoro', 'fiesta', 'ribera', next(0, 1), '17:00', '23:00', 18, ['Trío Aperitivo', 'Nina Surco'], 'Vermut, picada y vinilos hasta las 23:00.', [['General', 10000, 180, 54, 'Incluye un vermut']]),
  E('las-ballenas', 'Las Ballenas', 'recital', 'marea', next(5, 1), '21:30', '23:30', 0, ['Las Ballenas'], 'Canciones lentas para escuchar cerca del agua. Función única.', [['General', 24000, 320, 190, 'Asiento sin numerar']])]

const load = <T,>(s: 'localStorage' | 'sessionStorage', k: string, d: T): T => { try { return { ...d, ...JSON.parse(window[s].getItem(k) || '{}') } } catch { return d } }
const put = (s: 'localStorage' | 'sessionStorage', k: string, v: unknown) => { try { window[s].setItem(k, JSON.stringify(v)); return true } catch { return false } }
const PEND: Venue = { id: 'vejemplo', n: 'Club Norte', b: '', c: 'Salta', k: 'Boliche', who: 'Ana (ejemplo)', ph: '387 555 5555', m: 'hola@ejemplo.com', size: 'De 200 a 500 por fecha', note: 'Hacemos dos fechas por mes.' }
const fresh = (): State => ({ extra: [], venues: [PEND], fee: {}, orders: [], used: {}, paused: {}, own: 'violeta', edit: {}, dead: {}, voided: {}, promos: [], rrs: [], wait: [], fav: [], rsSold: [], hold: {} })
let S: State = load('localStorage', 'previa2', fresh()), T: Temp = load('sessionStorage', 'previa2t', { cart: null, ref: '', buyer: { n: '', m: '', d: '' }, draft: null })
let ver = 0; const subs = new Set<() => void>(), ping = () => { ver++; subs.forEach(f => f()) }
export const useStore = () => { useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => ver); return { ...S, ...T } }
export const set = (p: Partial<State>) => { S = { ...S, ...p }; const ok = put('localStorage', 'previa2', S); ping(); return ok }
export const temp = (p: Partial<Temp>) => { T = { ...T, ...p }; put('sessionStorage', 'previa2t', T); ping() }
export const get = () => ({ ...S, ...T })
export const reset = () => { temp({ cart: null, draft: null, ref: '' }); set(fresh()) }

/* los lugares de ejemplo no existen: la dirección tampoco */
VEN.forEach(v => { v.a = 'Calle de ejemplo 123' })
export const venues = () => [...VEN, ...S.venues.filter(v => v.ok)]
/* eventos reales, de la base. Se suman a los de ejemplo */
let LV: Venue[] = [], LE: Ev[] = [], LF: Record<string, number> = {}
export let liveReady = false
export const ART = (s: string) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(s)).map(x => [x.type, x.value])); return { d: `${p.year}-${p.month}-${p.day}`, h: `${p.hour}:${p.minute}` } }
/* si la fecha es en otro lugar, el evento lleva su propio lugar y se nombra a quien organiza */
const spot = (e: LiveEvent) => e.place ? 'en-' + e.id : e.venue.id
const fromLive = (e: LiveEvent): Ev => ({ id: e.id, t: e.title, cat: e.category, v: spot(e), ...ART(e.starts_at), end: ART(e.ends_at).h, age: e.min_age, desc: e.description, line: e.lineup, img: flyerUrl(e.flyer_url), bg: bgOf(e.id), live: true, selling: e.selling,
  tk: e.tickets.map(t => { const l = t.state === 'agotada' ? 0 : t.few_left ?? 1000; return { id: t.id, n: t.name, p: t.price / 100, cap: 1000, sold: 1000 - l, o: t.note || undefined, after: t.state === 'proxima' || undefined } }) })
export const bgOf = (id: string) => parseInt(id.slice(0, 2), 16) % 6 || 0
export const loadLive = () => rpc<LiveEvent[]>('catalog').then(l => { LE = l.filter(e => !e.paused && e.tickets.length).map(fromLive); LV = [...new Map(l.map(e => [spot(e), { id: spot(e), n: e.place || e.venue.name, b: e.place ? '' : e.venue.area, c: e.place && e.city || e.venue.city, a: (e.place ? e.address : e.venue.address) || undefined, by: e.place ? e.venue.name : undefined, ok: true }])).values()]; LF = Object.fromEntries(l.map(e => [spot(e), e.venue.fee_bps / 100])) }).catch(e => console.warn('No se pudo leer la cartelera', e)).finally(() => { liveReady = true; ping() })
export const places = () => [...LV, ...venues()]
export const ven = (id: string) => places().find(v => v.id === id) || VEN[0]
export const events = () => [...LE, ...S.extra, ...EVS].map(e => S.edit[e.id] ? { ...e, ...S.edit[e.id] } : e).sort((a, b) => at(a) - at(b))
export const upcoming = () => events().filter(e => !S.dead[e.id] && !S.hold[e.id] && at(e) > Date.now() - 6 * 36e5)
/* el primer evento de un recinto nuevo se revisa antes de salir a la venta */
export const needsReview = (v: string) => S.venues.some(x => x.id === v) && !S.extra.some(e => e.v === v && !S.hold[e.id])
export const evt = (id: string) => events().find(e => e.id === id)
export const rate = (v: string) => S.fee[v] ?? LF[v] ?? FEE
export const feeOf = (e: Ev, p: number) => Math.round(p * rate(e.v) / 100)
export const full = (e: Ev, p: number) => p + feeOf(e, p)
export const mine = (e: Ev, i: number) => S.orders.filter(o => !o.off && o.ev.id === e.id).flatMap(o => o.items).filter(x => x.i === i && !x.r).length
export const left = (e: Ev, i: number) => e.tk[i].cap - e.tk[i].sold - mine(e, i)
export const open = (e: Ev, i: number): boolean => !e.tk[i].after || i === 0 || (left(e, i - 1) <= 0 && open(e, i - 1))
export const from = (e: Ev) => { const p = e.tk.filter((_, i) => left(e, i) > 0 && open(e, i)).map(t => t.p); return S.paused[e.id] ? 'Venta en pausa' : !p.length ? 'Agotado' : Math.min(...p) ? `Desde ${money(full(e, Math.min(...p)))}` : 'Entrada libre' }
export const low = (e: Ev) => { const c = e.tk.reduce((s, t) => s + t.cap, 0), l = e.tk.reduce((s, _, i) => s + left(e, i), 0); return l > 0 && l / c < .36 }
/* códigos, RRPP, reventa y lista de espera */
const PR0: Promo[] = [{ id: 'p1', v: 'violeta', ev: '', code: 'VERANO10', pct: 10, max: 200, used: 46 }, { id: 'p2', v: 'nube', ev: 'fiesta-pomelo', code: 'POMELO15', pct: 15, max: 50, used: 12 }]
const RR0: Rr[] = VEN.flatMap((v, k) => [['Lucía', 10, 64, 1216000], ['Tomi', 8, 41, 779000], ['Cami', 8, 23, 437000]].slice(0, 3 - k % 2).map(([n, pct, a, g]) => ({ id: norm(n as string) + '-' + v.id, v: v.id, n: n as string, pct: pct as number, n0: Math.round(+a / (1 + k * .4)), g0: Math.round(+g / (1 + k * .4) / 1000) * 1000 })))
const RS0 = [{ code: 'RV-1', ev: 'noche-iman', i: 0, p: 15000 }, { code: 'RV-2', ev: 'noche-iman', i: 0, p: 13500 }, { code: 'RV-3', ev: 'baile-2000', i: 0, p: 9000 }]
const W0: Record<string, number> = { 'noche-iman': 18, 'baile-2000': 9 }
export const promos = (v: string) => [...PR0, ...S.promos].filter(p => p.v === v).map(p => ({ ...p, used: p.used + S.orders.filter(o => o.promo === p.id && !o.off).length }))
export const findPromo = (e: Ev, c: string) => promos(e.v).find(p => p.code === c.trim().toUpperCase() && (!p.ev || p.ev === e.id) && p.used < p.max)
export const rrs = (v: string) => [...RR0, ...S.rrs].filter(r => r.v === v).map(r => { const it = S.orders.filter(o => o.rr === r.id && !o.off && !S.dead[o.ev.id]).flatMap(o => o.items).filter(i => !i.r), g = r.g0 + it.reduce((a, i) => a + i.p, 0); return { ...r, sold: r.n0 + it.length, g, com: Math.round(g * r.pct / 100) } }).sort((a, b) => b.g - a.g)
export const findRr = (id: string) => [...RR0, ...S.rrs].find(r => r.id === id)
export type Listing = { code: string; ev: string; i: number; p: number; own?: boolean }
export const listings = (e: Ev): Listing[] => [...RS0.filter(r => r.ev === e.id && !S.rsSold.includes(r.code)), ...S.orders.filter(o => !o.off && o.ev.id === e.id).flatMap(o => o.items.filter(i => i.rs !== undefined && !i.gone).map(i => ({ code: i.code, ev: e.id, i: i.i, p: i.rs!, own: true })))].sort((a, b) => a.p - b.p)
export const waiting = (id: string) => (W0[id] || 0) + S.wait.filter(w => w.ev === id).length
export const holder = (o: Order, i: Item) => i.to?.n || o.buyer.n
export const unlockAt = (e: Ev) => at(e) - 6 * 36e5
export const fstamp = (t: number) => { const d = new Date(t); return `${fdate(iso(d)).toLowerCase()} a las ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
/* pago al recinto: tercer día hábil después del evento */
export const payday = (e: Ev) => { const d = at0(e.d); let n = 3; while (n) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) n-- } return iso(d) }
/* en GitHub Pages u otro dominio propio, los links apuntan a la misma página */
export const link = (h: string) => (import.meta.env.VITE_SITE === 'artifact' ? 'https://claude.ai/artifact/FzYLLaz5zESVNZvKyxHSs3' : location.origin + location.pathname) + '#' + h

/* link para compartir: una página por evento, así WhatsApp muestra el flyer. Los eventos reales la van a tener cuando haya servidor */
export const shareLink = (e: Ev) => import.meta.env.VITE_SITE !== 'artifact' && EVS.some(x => x.id === e.id) ? location.origin + location.pathname.replace(/[^/]*$/, '') + `e/${e.id}/` : link('evento-' + e.id)
export const shareText = (e: Ev) => `${e.t}\n${fdate(e.d)}, ${e.h} hs, ${ven(e.v).n}, ${ven(e.v).c}\n${shareLink(e)}`
export const mapUrl = (v: Venue) => 'https://www.google.com/maps/search/?' + new URLSearchParams({ api: '1', query: [LV.some(x => x.id === v.id) ? v.n : '', LV.some(x => x.id === v.id) ? v.a : '', v.b, v.c, 'Argentina'].filter(Boolean).join(', ') })

export type Cart = NonNullable<Temp['cart']>
export type Bill = { lines: { k: number; n: string; p: number }[]; n: number; sub: number; disc: number; pct: number; fee: number; tot: number }
export const bill = (e: Ev, c: Pick<Cart, 'q' | 'rs' | 'promo'>): Bill => {
  const l = c.rs ? listings(e).find(x => x.code === c.rs) : undefined, pr = !c.rs && c.promo ? findPromo(e, c.promo) : undefined, pct = pr?.pct || 0
  const lines = c.rs ? (l ? [{ k: 1, n: `${e.tk[l.i]?.n || 'Entrada'} (reventa)`, p: l.p }] : []) : e.tk.flatMap((t, i) => c.q[i] ? [{ k: c.q[i], n: t.n, p: t.p }] : [])
  const n = lines.reduce((a, x) => a + x.k, 0), sub = lines.reduce((a, x) => a + x.k * x.p, 0), net = lines.reduce((a, x) => a + x.k * Math.round(x.p * (1 - pct / 100)), 0), fee = lines.reduce((a, x) => a + x.k * feeOf(e, Math.round(x.p * (1 - pct / 100))), 0)
  return { lines, n, sub, disc: sub - net, pct, fee, tot: net + fee }
}
export const agg = (es: Ev[]) => es.reduce((r, e) => { if (S.dead[e.id]) return r
  e.tk.forEach(t => { r.n += t.sold; r.cap += t.cap; r.g += t.sold * t.p; r.f += t.sold * feeOf(e, t.p) })
  S.orders.filter(o => !o.off && !o.guest && o.ev.id === e.id).forEach(o => o.items.forEach(i => { r.f += i.f; if (!i.r) { r.n++; r.g += i.p } })); return r }, { n: 0, cap: 0, g: 0, f: 0 })
export const weekend = () => { const w = new Date().getDay(); return [iso(day(w === 6 || w === 0 ? 0 : 5 - w)), iso(day((7 - w) % 7))] }
