/* control en puerta real: lee el QR con la cámara. Cada entrada pasa una sola vez, aunque haya varias puertas */
import { useEffect, useRef, useState } from 'react'
import { Camera, CameraOff } from 'lucide-react'
import { A, Btn, Empty, Field, cls, inp } from './ui'
import { Bar, Gate, Gone, Wait, useData } from './mine'
import { NoSession, my, why, type Buyer, type MyPanel } from './api'
import { ART, fdate, norm, num } from './data'

type Res = { ok: boolean; t: string; d: string; k: number }
type Ans = { ok: boolean; name?: string; type?: string; why?: string; used_at?: string | null }
type Find = (v: HTMLVideoElement) => Promise<string | undefined>
const hour = (s: string) => { const x = ART(s); return `${fdate(x.d).toLowerCase()} a las ${x.h}` }
/* el lector del celular si existe; si no (iPhone), uno propio que se baja recién ahí */
async function reader(): Promise<Find> {
  const D = (window as any).BarcodeDetector
  if (D) try { if ((await D.getSupportedFormats()).includes('qr_code')) { const d = new D({ formats: ['qr_code'] }); return async v => (await d.detect(v))[0]?.rawValue } } catch { /* sigue con el propio */ }
  const { default: jsQR } = await import('jsqr'), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
  return async v => { const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)); c.width = v.videoWidth * k; c.height = v.videoHeight * k; if (!c.width) return; g.drawImage(v, 0, 0, c.width, c.height); return jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' })?.data }
}
function Cam({ onCode }: { onCode: (s: string) => void }) {
  const v = useRef<HTMLVideoElement>(null), cb = useRef(onCode), [on, setOn] = useState(false), [err, setErr] = useState(''); cb.current = onCode
  useEffect(() => {
    if (!on) return; let live = true, st: MediaStream | undefined, t = 0, lock: any
    const off = () => { live = false; clearTimeout(t); st?.getTracks().forEach(x => x.stop()); lock?.release?.().catch(() => {}) }
    /* al bloquear el celular la cámara se corta: se apaga del todo y se vuelve a abrir con el botón */
    const hid = () => { if (document.hidden) setOn(false) }; document.addEventListener('visibilitychange', hid)
    ;(async () => {
      try {
        if (!navigator.mediaDevices) throw 0
        st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }); if (!live) return off()
        const find = await reader(), n = v.current; if (!live || !n) return off(); n.srcObject = st; await n.play(); lock = await (navigator as any).wakeLock?.request('screen').catch(() => null); if (!live) return off()
        const go = async () => { if (!live) return; try { const s = await find(n); if (s && live) cb.current(s) } catch { /* cuadro ilegible */ } if (live) t = window.setTimeout(go, 160) }; go()
      } catch (e) { if (!live) return; off(); setErr((e as Error)?.name === 'NotAllowedError' ? 'El navegador no tiene permiso para usar la cámara. Activalo en los ajustes del sitio y volvé a abrirla.' : 'No pudimos abrir la cámara. Podés buscar a la persona en la lista.'); setOn(false) }
    })(); return () => { document.removeEventListener('visibilitychange', hid); off() }
  }, [on])
  return <div className="overflow-hidden rounded-2xl border border-line bg-panel">{on ? <div className="relative"><video ref={v} muted playsInline aria-label="Cámara" className="aspect-square w-full bg-black object-cover" /><div aria-hidden className="pointer-events-none absolute inset-[16%] rounded-3xl border-4 border-white/80" /><Btn k="soft" z="sm" className="absolute bottom-3 left-1/2 -translate-x-1/2" onClick={() => setOn(false)}><CameraOff size={16} />Cerrar cámara</Btn></div>
    : <div className="grid gap-4 p-5"><Btn z="lg" onClick={() => { setErr(''); setOn(true) }}><Camera size={20} />Abrir cámara</Btn><p className="text-mute">Apuntá al QR de la entrada. No hace falta sacar foto.</p>{err && <p role="alert" className="rounded-xl border border-hot px-4 py-3">{err}</p>}</div>}</div>
}

export const MyDoor = ({ id }: { id: string }) => <Gate><Door id={id} /></Gate>
function Door({ id }: { id: string }) {
  const p = useData<MyPanel>('my_panel'), b = useData<Buyer[]>('event_buyers', { event: id }), [r, setR] = useState<Res | null>(null), [q, setQ] = useState(''), [c, setC] = useState(''), busy = useRef(false), last = useRef({ s: '', t: 0 }), k = useRef(0)
  /* otras puertas también hacen ingresar gente: la lista se actualiza sola */
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) b.load() }, 20000); return () => clearInterval(t) }, [id])
  if (!p.d) return <Wait {...p} />
  const v = p.d.venues.find(v => v.events.some(e => e.id === id)), e = v?.events.find(e => e.id === id); if (!v || !e) return <Gone />
  const show = (ok: boolean, t: string, d: string) => { setR({ ok, t, d, k: ++k.current }); try { navigator.vibrate?.(ok ? 80 : [120, 80, 120]) } catch { /* */ } }
  const send = async (fn: string, body: object) => { if (busy.current) return; busy.current = true; try { const a = await my<Ans>(fn, { event: id, ...body }); if (a.ok) show(true, 'Adelante', [a.name, a.type].filter(Boolean).join(', ')); else if (a.why === 'ya_usada') show(false, 'Ya se usó', a.used_at ? `Ingresó el ${hour(a.used_at)}.` : 'Ya ingresó.'); else if (a.why === 'anulada') show(false, 'Anulada', 'La compra se canceló o se devolvió.'); else show(false, 'No es de este evento', 'Ese código no corresponde a ninguna entrada de esta fecha.'); b.load() } catch (x) { if (!(x instanceof NoSession)) { last.current.s = ''; show(false, 'No se pudo controlar', why(x)) } } finally { busy.current = false } }
  /* el mismo QR delante de la cámara no se manda dos veces: recién cuando deja de verse por 3 segundos */
  const scan = (s: string) => { const n = Date.now(), same = last.current.s === s && n - last.current.t < 3000; if (busy.current) return; last.current = { s, t: n }; if (!same) send('check_in', { code: s.trim() }) }
  const used = b.d?.filter(x => x.status === 'used').length || 0, val = b.d?.filter(x => x.status !== 'void') || [], l = val.filter(x => norm(x.name + ' ' + x.dni).includes(norm(q)))
  if (e.status !== 'published' && e.status !== 'paused') return <><Bar p={p.d} cur="p" /><h1 tabIndex={-1} className="sr-only">Control en puerta</h1><Empty t="Este evento no está publicado" d="El control en puerta se habilita cuando el evento sale a la venta."><A to={'mi-evento-' + id} className={cls()}>Volver al evento</A></Empty></>
  return <><Bar p={p.d} cur="p" /><div className="mb-6 flex flex-wrap items-center justify-between gap-4"><div className="min-w-0"><h1 tabIndex={-1} className="text-[clamp(30px,4.4vw,48px)]">Control en puerta</h1><p className="mt-2 text-lg text-neutral-300">{e.title}</p></div><A to={'mi-evento-' + id} className={cls('soft', 'sm')}>Volver al evento</A></div>
    <div className="grid gap-6 lg:grid-cols-2"><div className="grid content-start gap-4"><div role="status" aria-live="assertive">{r ? <div key={r.k} className={`rounded-2xl p-5 text-black ${r.ok ? 'bg-ok' : 'bg-hot'}`}><p className="disp text-3xl">{r.t}</p><p className="mt-1 break-words text-lg font-medium">{r.d}</p></div> : <p className="rounded-2xl border border-line p-5 text-mute">Acá vas a ver si la entrada es válida.</p>}</div><Cam onCode={scan} />
      <details className="rounded-2xl border border-line px-5"><summary className="flex min-h-14 cursor-pointer items-center font-medium">Escribir el código a mano</summary><form noValidate className="grid gap-3 pb-5" onSubmit={x => { x.preventDefault(); if (c.trim()) { send('check_in', { code: c.trim().toLowerCase() }); setC('') } }}><Field id="p-c" label="Código" autoComplete="off" autoCapitalize="none" value={c} onChange={x => setC(x.target.value)} /><button className={cls('line')}>Controlar</button></form></details></div>
      <div><div className="mb-3 flex items-baseline justify-between gap-3"><h2 className="text-lg">Lista de ingreso</h2>{b.d && <p><b>{num(used)}</b> <span className="text-mute">de {num(val.length)} adentro</span></p>}</div>{!b.d ? <Wait {...b} /> : !val.length ? <p className="text-mute">Todavía no se vendieron entradas.</p> : <><input type="search" aria-label="Buscar en la lista" placeholder="Nombre o DNI" value={q} onChange={x => setQ(x.target.value)} className={inp + ' mb-3'} /><ul className="divide-y divide-line rounded-2xl border border-line px-4">{l.slice(0, 100).map(x => <li key={x.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><b className="block truncate">{x.name}</b><p className="text-[15px] text-mute">DNI {x.dni}, {x.type}</p></div>{x.status === 'used' ? <span className="text-ok">Ingresó</span> : <Btn k="soft" z="sm" aria-label={`Hacer ingresar a ${x.name}`} onClick={() => send('check_in_ticket', { ticket: x.id })}>Ingresar</Btn>}</li>)}{!l.length && <li className="py-4 text-mute">Nadie coincide con esa búsqueda.</li>}</ul>{l.length > 100 && <p className="pt-3 text-mute">Se ven 100 de {num(l.length)}. Buscá por nombre o DNI.</p>}</>}</div></div></>
}
