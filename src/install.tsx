import { useEffect, useState } from 'react'
import { Smartphone } from 'lucide-react'
import { Btn } from './ui'
/* instalar la página como app: Android avisa cuándo se puede; en iPhone se hace desde el menú Compartir */
type Ask = Event & { prompt: () => Promise<void> }
let ask: Ask | null = null; const subs = new Set<() => void>()
addEventListener('beforeinstallprompt', e => { if (!matchMedia('(pointer:coarse)').matches) return; e.preventDefault(); ask = e as Ask; subs.forEach(f => f()) })
addEventListener('appinstalled', () => { ask = null; subs.forEach(f => f()) })
const inApp = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const ios = /iPhone|iPod|iPad/.test(navigator.userAgent) && !/Instagram|FBAN|FBAV|TikTok|musical_ly/.test(navigator.userAgent)
export function Install() {
  const [, re] = useState(0), [how, setHow] = useState(false)
  useEffect(() => { const f = () => re(n => n + 1); subs.add(f); return () => { subs.delete(f) } }, [])
  if (import.meta.env.VITE_SITE === 'artifact' || inApp() || (!ask && !ios)) return null
  return <section className="wrap pb-10"><div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-panel p-5"><span className="grid size-12 flex-none place-items-center rounded-full bg-white text-black"><Smartphone size={22} /></span><div className="min-w-0 flex-1"><h2 className="text-lg">Nocheo en tu celular</h2><p className="mt-1 text-[15px] text-mute">Abrila desde tu pantalla de inicio, como una app.</p></div>
    {how ? <ol role="status" className="grid w-full list-decimal gap-1 pl-5 text-neutral-300"><li>Tocá el botón Compartir del navegador.</li><li>Elegí “Agregar a inicio”.</li><li>Confirmá con “Agregar”.</li></ol> : <Btn className="max-sm:w-full" onClick={() => { if (ask) { const a = ask; ask = null; a.prompt().catch(() => {}); re(n => n + 1) } else setHow(true) }}>{ask ? 'Instalar' : 'Ver cómo'}</Btn>}</div></section>
}
if (import.meta.env.PROD && import.meta.env.VITE_SITE !== 'artifact' && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}) })
