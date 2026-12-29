import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import { Compass, Heart, Home as HomeIcon, Search, Ticket } from 'lucide-react'
import './index.css'
import { A, Toaster, clearForward, cls, forward, recall, useRoute } from './ui'
import { Explore, Home, VenuePage, filterBy, searchFor } from './public'
import { Work } from './work'
import { Help, Privacy, Terms } from './legal'
import { Checkout, EventPage, Regret, Tickets } from './buy'
import { Manage, Money, Promoters } from './manage'
import { Install } from './install'
import { fromLink } from './api'
import { MyAdmin, MyEdit, MyEventPage, MyPanelPage } from './mine'
import { MyCheckout, MyOrders, PayBack } from './pay'
import { MyDoor } from './door'
import { evt, findRr, loadLive, temp } from './data'
import { Admin, Create, Door, Panel } from './panel'

const V: Record<string, () => ReactNode> = { inicio: Home, explorar: () => <Explore />, guardados: () => <Explore saved />, compra: Checkout, 'mis-entradas': Tickets, arrepentimiento: Regret, 'trabaja-con-nocheo': Work, 'trabaja-con-previa': Work, recintos: Work, ayuda: Help, terminos: Terms, privacidad: Privacy, panel: Panel, 'nuevo-evento': Create, puerta: Door, rrpp: Promoters, cobros: Money, administracion: Admin, 'mi-panel': MyPanelPage, 'mi-administracion': MyAdmin, 'mis-compras': MyOrders }
const Logo = () => <A to="inicio" aria-label="Nocheo, inicio" className="flex items-center gap-2.5"><svg viewBox="0 0 28 28" className="size-7" aria-hidden><circle cx="14" cy="14" r="14" fill="#fff" /><circle cx="18" cy="14" r="9" fill="#000" /></svg><span className="disp text-[25px] !tracking-[-.05em]" style={{ fontStretch: '125%' }}>Nocheo</span></A>
function App() {
  const r0 = useRoute(), m = /^con-([a-z0-9]+-[a-z0-9]+)-(.+)$/.exec(r0), r = m && evt(m[2]) ? 'evento-' + m[2] : r0, ev = r.startsWith('evento-'), P = ev ? null : V[r] || Home, pro = ['panel', 'nuevo-evento', 'puerta', 'rrpp', 'cobros'].includes(r) || r.startsWith('gestionar-') ? 'p' : r === 'administracion' ? 'a' : /^(mi-|mis-compras$|comprar-|pago-)/.test(r) ? 'm' : 'c', [q, setQ] = useState(''), [sc, setSc] = useState(false)
  /* link de un RRPP: #con-<rrpp>-<evento> */
  useEffect(() => { if (m && findRr(m[1])) temp({ ref: m[1] }) }, [r0])
  useLayoutEffect(() => { const fwd = forward; clearForward(); scrollTo(0, fwd ? 0 : recall(r)); if (fwd) document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true }) }, [r])
  useEffect(() => { const f = () => setSc(scrollY > 12); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [])
  const nav = 'relative py-3 font-medium transition hover:text-white aria-[current=page]:text-white aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0 aria-[current=page]:after:bottom-1.5 aria-[current=page]:after:h-0.5 aria-[current=page]:after:bg-white text-neutral-300'
  const tabs: [string, string, ReactNode][] = [['inicio', 'Inicio', <HomeIcon size={21} />], ['explorar', 'Explorar', <Compass size={21} />], ['mis-entradas', 'Entradas', <Ticket size={21} />], ['guardados', 'Guardados', <Heart size={21} />]]
  return <MotionConfig reducedMotion="user"><div className="flex min-h-dvh flex-col">
    {pro !== 'm' && <div className="relative z-50 bg-raise text-sm"><div className="wrap flex min-h-11 items-center justify-between gap-3"><span className="text-neutral-300"><span className="max-sm:hidden">Versión de prueba con eventos y pagos de ejemplo</span><span className="sm:hidden">Datos de ejemplo</span></span><nav aria-label="Ver la página como" className="flex">{[['inicio', 'Público', 'c'], ['panel', 'Recinto', 'p'], ['administracion', 'Vos', 'a']].map(([h, t, k]) => <A key={k} to={h} aria-current={pro === k ? 'true' : undefined} className={`grid h-11 place-items-center px-3 ${pro === k ? 'font-semibold text-white underline decoration-2 underline-offset-[6px]' : 'text-mute hover:text-white'}`}>{t}</A>)}</nav></div></div>}
    <header className={`sticky top-0 z-40 transition-colors duration-300 ${sc ? 'bg-black/85 backdrop-blur-lg' : ''}`}><div className="wrap flex h-20 items-center gap-6 lg:gap-9"><Logo />
      <form role="search" onSubmit={e => { e.preventDefault(); searchFor(q); setQ('') }} className="relative max-w-[320px] flex-1 max-md:hidden"><Search size={18} className="absolute left-4 top-[15px] text-mute" /><input id="q-top" type="search" value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar" placeholder="Evento, artista o lugar" className="h-12 w-full rounded-full border border-neutral-700 bg-neutral-900/80 pl-11 pr-4 transition placeholder:text-neutral-400 hover:border-neutral-500 focus:border-white focus:outline-none" /></form>
      <nav aria-label="Principal" className="ml-auto flex items-center gap-7 max-md:hidden"><A to="explorar" className={nav} aria-current={r === 'explorar' ? 'page' : undefined}>Explorar</A><A to="mis-entradas" className={nav} aria-current={r === 'mis-entradas' ? 'page' : undefined}>Mis entradas</A></nav><A to="explorar" aria-label="Buscar eventos" className="ml-auto grid size-12 place-items-center rounded-full border border-neutral-700 md:hidden"><Search size={20} /></A></div></header>
    <main className="flex-1" key={r}>{ev ? <EventPage id={r.slice(7)} /> : r.startsWith('recinto-') ? <VenuePage id={r.slice(8)} /> : r.startsWith('comprar-') ? <MyCheckout id={r.slice(8)} /> : r.startsWith('pago-') ? <PayBack id={r.slice(5)} /> : r.startsWith('mi-puerta-') ? <MyDoor id={r.slice(10)} /> : r.startsWith('mi-evento-') ? <MyEventPage id={r.slice(10)} /> : r.startsWith('mi-editar-') ? <MyEdit key={r} id={r.slice(10)} /> : r.startsWith('gestionar-') ? <Manage id={r.slice(10)} /> : P && <P />}</main>
    {(r === 'inicio' || r === 'mis-entradas') && <Install />}
    <footer className="border-t border-line pb-24 md:pb-0"><div className="wrap flex flex-wrap items-center justify-between gap-x-10 gap-y-6 py-10"><div><Logo /><p className="mt-3 text-sm text-mute">Versión de prueba. Ningún evento de esta página es real.</p></div><nav aria-label="Pie" className="flex flex-wrap items-center gap-x-7 gap-y-2 text-neutral-300"><A to="ayuda" className="py-3 hover:text-white">Ayuda</A><A to="terminos" className="py-3 hover:text-white">Términos</A><A to="privacidad" className="py-3 hover:text-white">Privacidad</A><A to="trabaja-con-nocheo" className="py-3 hover:text-white">Trabajá con Nocheo</A><A to="arrepentimiento" className={cls('line', 'sm')}>Botón de arrepentimiento</A></nav></div></footer>
    {!ev && r !== 'compra' && pro === 'c' && <nav aria-label="Secciones" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-black/95 backdrop-blur md:hidden">{tabs.map(([h, t, ic]) => { const on = h === r; return <A key={h} to={h} onClick={() => { if (h === 'explorar') filterBy({}) }} aria-current={on ? 'page' : undefined} className={`grid h-16 place-content-center justify-items-center gap-1 text-[13px] ${on ? 'text-white' : 'text-neutral-400'}`}>{ic}{t}</A> })}</nav>}
    <Toaster /></div></MotionConfig>
}
fromLink()
loadLive()
createRoot(document.getElementById('root')!).render(<App />)
