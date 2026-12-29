import { useEffect, useRef, useState, type ReactNode, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type InputHTMLAttributes } from 'react'
import { flushSync } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { Heart, Minus, Plus, Ticket } from 'lucide-react'
import qrcode from 'qrcode-generator'
import { type Ev, tag, ven, from, low, useStore, set, link } from './data'

/* rutas: un #nombre por vista, con transición nativa entre pantallas */
const cur = () => decodeURIComponent(location.hash.slice(1)) || 'inicio'
let setR: (s: string) => void = () => {}; const pos: Record<string, number> = {}
export function useRoute() {
  const [r, set] = useState(cur); setR = set
  useEffect(() => { try { history.scrollRestoration = 'manual' } catch { /* */ } const f = () => set(cur()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const back = useRef(true)
  useEffect(() => { back.current = false }, [r])
  return r
}
export const remember = (r: string) => { pos[r] = scrollY }
export const recall = (r: string) => pos[r] || 0
export let forward = false; export const clearForward = () => { forward = false }
export function go(h: string, el?: HTMLElement | null) {
  if (h === cur()) { scrollTo({ top: 0, behavior: 'smooth' }); return }
  remember(cur()); const run = () => { forward = true; location.hash = h; flushSync(() => setR(h)) }
  const d = document as Document & { startViewTransition?: (f: () => void) => { finished: Promise<void>; ready: Promise<void> } }
  if (!d.startViewTransition || matchMedia('(prefers-reduced-motion:reduce)').matches) return run()
  if (el) el.style.viewTransitionName = 'flyer'
  const t = d.startViewTransition(() => { if (el) el.style.viewTransitionName = ''; run() }); t.ready.catch(() => {}); t.finished.catch(() => {})
}
export function A({ to, children, flyer, ...p }: { to: string; flyer?: boolean } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a href={'#' + to} {...p} onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); p.onClick?.(e); go(to, flyer ? e.currentTarget.querySelector<HTMLElement>('[data-flyer]') : null) }}>{children}</a>
}

const B = 'inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition duration-150 active:scale-[.97] disabled:active:scale-100 select-none'
const K = { main: 'bg-white text-black hover:bg-neutral-300 disabled:bg-neutral-800 disabled:text-neutral-400', line: 'border border-neutral-600 text-white hover:border-white hover:bg-white hover:text-black', soft: 'bg-raise text-white hover:bg-neutral-700' }
const Z = { md: 'h-12 px-6', lg: 'h-14 px-8 text-[17px]', sm: 'h-11 px-4 text-[15px]' }
export const cls = (k: keyof typeof K = 'main', z: keyof typeof Z = 'md', x = '') => `${B} ${K[k]} ${Z[z]} ${x}`
export const Btn = ({ k, z, className, ...p }: { k?: keyof typeof K; z?: keyof typeof Z } & ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" {...p} className={cls(k, z, className)} />

export const Flyer = ({ e, className = '' }: { e: { t: string; img?: string; bg?: number }; className?: string }) => e.img
  ? <img data-flyer src={e.img} alt="" draggable={false} className={`aspect-square w-full object-cover ${className}`} />
  : <div data-flyer className={`relative aspect-square w-full overflow-hidden [container-type:inline-size] ${className}`}><img src={`./flyers/fondo-${e.bg ?? 0}.jpg`} alt="" draggable={false} className="absolute inset-0 size-full object-cover" /><div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent to-60%" /><span className="disp absolute inset-x-[5cqw] bottom-[5cqw] break-words" style={{ fontSize: e.t.length > 18 ? '11cqw' : '15cqw' }}>{e.t}</span></div>

export const Card = ({ e, className = '' }: { e: Ev; className?: string }) => {
  const v = ven(e.v), s = useStore(), on = s.fav.includes(e.id)
  return <div className={`relative h-full ${className}`}><A to={'evento-' + e.id} flyer className="group flex h-full flex-col overflow-hidden rounded-2xl bg-panel ring-1 ring-white/10 transition hover:ring-white/40">
    <div className="overflow-hidden"><Flyer e={e} className="transition-transform duration-500 ease-out group-hover:scale-[1.04]" /></div>
    <div className="flex flex-1 flex-col p-3 sm:p-4"><p className="flex items-baseline justify-between gap-2 text-[15px]"><span className="font-semibold">{tag(e.d)}</span>{low(e) && <span className="text-sm text-hot">Últimas</span>}</p><h3 className="disp mt-1.5 line-clamp-2 text-[16px] leading-tight sm:text-[19px]">{e.t}</h3><p className="mt-1.5 text-[15px] leading-snug text-mute"><span className="block truncate">{v.n}</span><span className="block truncate">{v.c}</span></p>
      <p className="mt-auto flex min-h-11 items-end pr-9 pt-3 text-[15px] font-semibold">{from(e)}</p></div></A>
    <button type="button" aria-pressed={on} aria-label={`Guardar ${e.t}`} onClick={() => { set({ fav: on ? s.fav.filter(x => x !== e.id) : [...s.fav, e.id] }); toast(on ? 'Quitado de guardados' : 'Guardado') }} className="absolute bottom-0.5 right-0.5 grid size-11 place-items-center rounded-full text-neutral-300 transition hover:text-white active:scale-90 sm:bottom-1.5 sm:right-1.5"><Heart size={20} className={on ? 'fill-white text-white' : ''} /></button></div>
}
export const copy = (h: string, m = 'Link copiado') => { const p = navigator.clipboard?.writeText(h.startsWith('#') ? link(h.slice(1)) : h); p ? p.then(() => toast(m), () => toast('No se pudo copiar')) : toast('No se pudo copiar') }

export const Step = ({ n, max, name, set }: { n: number; max: number; name: string; set: (n: number) => void }) => {
  const b = 'grid size-11 place-items-center rounded-full border border-neutral-600 transition hover:border-white hover:bg-white hover:text-black active:scale-90 disabled:pointer-events-none disabled:opacity-25'
  return <div className="flex items-center"><button type="button" className={b} disabled={!n} onClick={() => set(n - 1)} aria-label={`Quitar ${name}`}><Minus size={18} /></button>
    <output className="relative h-7 w-10 overflow-hidden text-center text-lg font-semibold"><AnimatePresence initial={false} mode="popLayout"><motion.span key={n} className="absolute inset-0" initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }} transition={{ duration: .16 }}>{n}</motion.span></AnimatePresence></output>
    <button type="button" className={b} disabled={n >= max} onClick={() => set(n + 1)} aria-label={`Agregar ${name}`}><Plus size={18} /></button></div>
}
export const inp = 'w-full h-12 rounded-xl border border-line bg-panel px-4 text-white placeholder:text-neutral-500 transition hover:border-neutral-500 focus:border-white focus:outline-none aria-[invalid=true]:border-hot'
export const Field = ({ id, label, err, hint, ...p }: { id: string; label: string; err?: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) =>
  <div><label htmlFor={id} className="mb-1.5 block font-medium">{label}</label><input id={id} {...p} className={inp} aria-invalid={!!err} aria-describedby={id + '-x'} /><p id={id + '-x'} className={`mt-1.5 text-sm ${err ? 'text-hot' : 'text-mute'}`}>{err || hint}</p></div>

export const Qr = ({ t }: { t: string }) => { const q = qrcode(0, 'M'); q.addData(t); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`; return <svg viewBox={`0 0 ${n + 4} ${n + 4}`} shapeRendering="crispEdges" role="img" aria-label="Código QR de ejemplo" className="block w-full rounded-lg bg-white"><path d={d} /></svg> }

let push: (s: string) => void = () => {}
export const toast = (s: string) => push(s)
export function Toaster() {
  const [m, set] = useState<{ s: string; k: number } | null>(null); push = s => set({ s, k: Date.now() })
  useEffect(() => { if (!m) return; const t = setTimeout(() => set(null), 3000); return () => clearTimeout(t) }, [m])
  return <div role="status" className="pointer-events-none fixed inset-x-4 bottom-24 z-[60] flex justify-center md:bottom-8"><AnimatePresence>{m && <motion.div key={m.k} initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }} className="rounded-full bg-white px-5 py-3 font-semibold text-black shadow-2xl">{m.s}</motion.div>}</AnimatePresence></div>
}
export const Empty = ({ t, d, children }: { t: string; d: string; children?: ReactNode }) => <div className="grid justify-items-center gap-3 rounded-2xl border border-line px-6 py-16 text-center"><Ticket className="text-mute" size={30} /><h2 className="text-2xl">{t}</h2><p className="max-w-[44ch] text-mute">{d}</p><div className="mt-3">{children}</div></div>
