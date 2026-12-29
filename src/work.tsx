import { useState, type ReactNode } from 'react'
import { BarChart3, ChevronDown, Megaphone, ScanLine, Tags, Undo2, Wallet } from 'lucide-react'
import { A, Field, Flyer, cls, inp } from './ui'
import { ApiError, rpc } from './api'
import { FEE, agg, evt, fdate, money, num, rrs, useStore, ven } from './data'

const mailOk = (s: string) => /^\S+@\S+\.\S+$/.test(s)
const KINDS = ['Boliche', 'Sala o teatro', 'Bar', 'Productora', 'Otro'], SIZES = ['Hasta 200 personas por fecha', 'De 200 a 500 por fecha', 'De 500 a 1.500 por fecha', 'Más de 1.500 por fecha']
const KEY: Record<string, string> = { Boliche: 'boliche', 'Sala o teatro': 'sala', Bar: 'bar', Productora: 'productora', Otro: 'otro' }
const GET: [ReactNode, string, string][] = [
  [<Tags size={22} />, 'Tandas y descuentos', 'Cada tanda sale sola cuando se agota la anterior, y creás códigos con tope de usos.'],
  [<Megaphone size={22} />, 'RRPP con link propio', 'Ves cuánto vendió cada uno y la comisión que le corresponde.'],
  [<ScanLine size={22} />, 'Control en puerta', 'Validás cada QR una sola vez y tenés la lista de invitados a mano.'],
  [<BarChart3 size={22} />, 'Ventas en vivo', 'Cuánto vendiste, qué tanda falta y quién compró, desde el celular.'],
  [<Undo2 size={22} />, 'Cambios y devoluciones', 'Reprogramás o cancelás en un paso, y cada comprador se entera.'],
  [<Wallet size={22} />, 'Cobros claros', 'Sabés cuánto te corresponde de cada evento y qué día lo cobrás.']]
const HOW = [['Contanos de tu lugar', 'Completás el formulario. Lleva dos minutos.'], ['Hablamos', 'Te escribimos por WhatsApp, vemos tus fechas y acordamos el cargo por servicio.'], ['Cargás tu primer evento', 'Te damos acceso al panel. Revisamos ese primer evento antes de que salga a la venta.'], ['Vendés', 'Desde ahí publicás tus fechas cuando quieras, sin esperar aprobación.']]
const FAQ = [['¿Cuánto me cuesta?', `Publicar no tiene costo. Cobrás el valor completo de tu entrada y el público paga el cargo por servicio, que en general es del ${FEE}%.`], ['¿Cuándo cobro?', 'Al tercer día hábil después de cada evento. Así, si se cancela, el público recupera su dinero.'], ['Soy productora y no tengo un lugar fijo, ¿puedo sumarme?', 'Sí. Elegí Productora en el formulario y contanos dónde hacés tus fechas.'], ['¿Por qué revisan el primer evento?', 'Para que nadie publique una fiesta que no existe. Cuida al público y también a tu nombre.']]

function Peek() {
  const e = evt('noche-iman'); if (!e) return null
  const a = agg([e]), r = rrs(e.v).slice(0, 3), mx = Math.max(1, ...r.map(x => x.g))
  return <div aria-label="Ejemplo del panel del recinto" role="img" className="rounded-3xl border border-line bg-panel p-4 sm:p-6"><div className="flex items-center gap-4"><div className="w-20 flex-none"><Flyer e={e} className="rounded-xl" /></div><div className="min-w-0"><p className="disp truncate text-xl">{e.t}</p><p className="mt-1 text-[15px] text-mute">{fdate(e.d)}, {ven(e.v).n}</p></div></div>
    <div className="mt-5 rounded-2xl bg-white p-5 text-black"><p className="text-neutral-600">Vendido</p><p className="disp mt-1 text-[clamp(28px,4vw,42px)]">{money(a.g)}</p><p className="mt-3 text-[15px]">{num(a.n)} de {num(a.cap)} entradas</p><div className="mt-2 h-1.5 rounded-full bg-neutral-300"><div className="h-full rounded-full bg-black" style={{ width: a.n / a.cap * 100 + '%' }} /></div></div>
    <ul className="mt-5 grid gap-3">{r.map(x => <li key={x.id} className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-3 text-[15px]"><span className="font-semibold">{x.n}</span><span className="h-1.5 rounded-full bg-line"><span className="block h-full rounded-full bg-white" style={{ width: x.g / mx * 100 + '%' }} /></span><span className="text-mute">{num(x.sold)} entradas</span></li>)}</ul></div>
}

const F0 = { n: '', c: '', who: '', ph: '', m: '', ig: '', note: '' }
export function Work() {
  useStore(); const [f, setF] = useState(F0), [kind, setKind] = useState(KINDS[0]), [size, setSize] = useState(SIZES[0]), [err, setErr] = useState<Record<string, string>>({}), [ok, setOk] = useState(''), [busy, setBusy] = useState(false), [fail, setFail] = useState(''), [p, setP] = useState(20000)
  const b = (k: keyof typeof F0) => ({ id: 'j-' + k, value: f[k], err: err[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  const toForm = () => { document.getElementById('sumate')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); document.getElementById('j-n')?.focus({ preventScroll: true }) }
  const sub = async () => {
    if (busy) return
    const x: Record<string, string> = {}, t = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()])) as typeof F0
    if (t.n.length < 2) x.n = 'Escribí el nombre.'; if (t.c.length < 2) x.c = 'Escribí la ciudad.'; if (t.who.length < 2) x.who = 'Escribí tu nombre.'; if (t.ph.replace(/\D/g, '').length < 8) x.ph = 'Escribí el número con código de área.'; if (!mailOk(t.m)) x.m = 'Escribí un mail completo, como hola@lugar.com.'
    setErr(x); const k = Object.keys(x)[0]; if (k) { document.getElementById('j-' + k)?.focus(); return }
    setBusy(true); setFail('')
    try { await rpc('send_lead', { p: { name: t.n, kind: KEY[kind], city: t.c, contact_name: t.who, phone: t.ph, email: t.m, instagram: t.ig, size, note: t.note } }); setOk(t.n) }
    catch (e) { setFail(e instanceof ApiError ? e.message : 'No pudimos enviarlo. Revisá tu conexión y probá de nuevo. No perdiste lo que escribiste.') }
    finally { setBusy(false) }
  }
  const h2 = 'text-[clamp(26px,4vw,44px)]'
  return <>
    <section className="wrap grid items-center gap-12 py-10 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:py-16 lg:gap-20"><div><h1 tabIndex={-1} className="text-[clamp(42px,6.6vw,84px)]">Trabajá con Previa</h1><p className="mt-6 max-w-[44ch] text-lg text-neutral-300">Para boliches, salas, teatros y productoras. Publicás tus fechas, seguís las ventas y controlás el ingreso desde un solo panel.</p><div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3"><button onClick={toForm} className={cls('main', 'lg')}>Quiero sumarme</button><A to="panel" className="py-3 text-neutral-300 underline underline-offset-4 hover:text-white">Ya tengo cuenta</A></div></div><Peek /></section>
    <section className="wrap py-10 md:py-14"><h2 className={h2}>Todo para tu noche</h2><ul className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">{GET.map(([ic, t, d]) => <li key={t} className="flex gap-4"><span className="mt-0.5 flex-none">{ic}</span><div><h3 className="text-lg font-semibold">{t}</h3><p className="mt-1 text-mute">{d}</p></div></li>)}</ul></section>
    <section className="mt-6 border-y border-line bg-panel"><div className="wrap grid gap-12 py-14 md:grid-cols-2 md:py-20 lg:gap-20"><div><h2 className={h2}>Cómo empezás</h2><ol className="mt-8 grid gap-6">{HOW.map(([t, d], i) => <li key={t} className="flex gap-4"><span className="grid size-9 flex-none place-items-center rounded-full border border-neutral-600 font-semibold">{i + 1}</span><div><h3 className="text-lg font-semibold">{t}</h3><p className="text-mute">{d}</p></div></li>)}</ol></div>
      <div><h2 className={h2}>Cuánto cobrás</h2><p className="mt-4 text-neutral-300">El precio que ponés es el que recibís. El cargo se suma aparte y lo paga el público.</p><label htmlFor="sim" className="mt-8 flex items-baseline justify-between font-medium"><span>Si tu entrada vale</span><b className="text-xl">{money(p)}</b></label><input id="sim" type="range" min={2000} max={60000} step={1000} value={p} onChange={e => setP(+e.target.value)} className="my-3 h-11 w-full accent-white" /><dl className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-white p-4 text-black"><dt className="text-[15px] text-neutral-600">Vos cobrás</dt><dd className="text-2xl font-semibold">{money(p)}</dd></div><div className="rounded-xl bg-raise p-4"><dt className="text-[15px] text-mute">El público paga</dt><dd className="text-2xl font-semibold">{money(p * (1 + FEE / 100))}</dd></div></dl></div></div></section>
    <section id="sumate" className="wrap grid scroll-mt-20 gap-10 py-14 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:py-20 lg:gap-20"><div><h2 className={h2}>Contanos de tu lugar</h2><p className="mt-4 max-w-[40ch] text-neutral-300">Con esto ya podemos escribirte. Los datos de cobro te los pedimos después, cuando arreglemos.</p></div>
      {ok ? <div className="h-fit rounded-2xl border border-line bg-panel p-6" role="status"><h3 className="disp text-2xl">Recibimos tu pedido</h3><p className="my-4 text-neutral-300">Gracias por sumar a {ok}. Te vamos a escribir por WhatsApp o por mail para contarte cómo sigue.</p><A to="explorar" className={cls()}>Ver la cartelera</A></div> : <form noValidate className="grid gap-4" onSubmit={e => { e.preventDefault(); sub() }}>
        <fieldset><legend className="mb-2 font-medium">¿Qué tenés?</legend><div className="flex flex-wrap gap-2">{KINDS.map(k => <label key={k} className={`flex h-11 items-center rounded-full border px-4 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white ${k === kind ? 'border-white bg-white font-semibold text-black' : 'border-neutral-600 hover:border-white'}`}><input type="radio" name="kind" className="sr-only" checked={k === kind} onChange={() => setKind(k)} />{k}</label>)}</div></fieldset>
        <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2"><Field label={kind === 'Productora' ? 'Nombre de la productora' : 'Nombre del lugar'} autoComplete="organization" maxLength={80} {...b('n')} /><Field label="Ciudad" autoComplete="address-level2" maxLength={80} {...b('c')} /><Field label="Tu nombre" autoComplete="name" maxLength={120} {...b('who')} /><Field label="WhatsApp" type="tel" autoComplete="tel" placeholder="11 5555 5555" maxLength={40} {...b('ph')} /><Field label="Mail" type="email" autoComplete="email" maxLength={160} {...b('m')} /><Field label="Instagram (opcional)" placeholder="@tulugar" maxLength={80} {...b('ig')} /></div>
        <div><label htmlFor="j-size" className="mb-1.5 block font-medium">¿Cuánta gente va?</label><select id="j-size" className={inp + ' pr-9'} value={size} onChange={e => setSize(e.target.value)}>{SIZES.map(x => <option key={x}>{x}</option>)}</select></div>
        <div><label htmlFor="j-note" className="mb-1.5 block font-medium">¿Algo más? (opcional)</label><textarea id="j-note" rows={3} maxLength={400} placeholder="Tu próxima fecha, con quién vendés hoy" className={inp + ' h-auto py-3'} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></div>
        {fail && <p role="alert" className="rounded-xl border border-hot px-4 py-3">{fail}</p>}<button disabled={busy} className={cls('main', 'lg', 'sm:justify-self-start')}>{busy ? 'Enviando' : 'Enviar pedido'}</button><p className="text-[15px] text-mute">Usamos estos datos solo para contactarte por tu pedido.</p></form>}</section>
    <section className="wrap grid gap-8 pb-16 md:grid-cols-[1fr_1.4fr] md:pb-24"><h2 className={h2}>Preguntas de los lugares</h2><div className="divide-y divide-line border-y border-line">{FAQ.map(([q, a]) => <details key={q} className="group"><summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">{q}<ChevronDown className="flex-none transition group-open:rotate-180" size={20} /></summary><p className="max-w-[60ch] pb-5 text-neutral-300">{a}</p></details>)}</div></section>
  </>
}
