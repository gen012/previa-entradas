import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { A, cls } from './ui'
import { FAQ } from './public'
import { FEE } from './data'

const Page = ({ t, d, children }: { t: string; d?: string; children: ReactNode }) => <section className="wrap max-w-[820px] py-8 md:py-14"><h1 tabIndex={-1} className="text-[clamp(34px,6vw,68px)]">{t}</h1>{d && <p className="mt-5 text-lg text-neutral-300">{d}</p>}{children}</section>
const Draft = () => <p className="mt-6 rounded-xl bg-raise px-5 py-4 text-neutral-200">Este texto es un borrador. Falta completar los datos del titular y que lo revise un abogado antes de vender entradas reales.</p>
const Doc = ({ s }: { s: [string, string[]][] }) => <div className="mt-10 grid gap-9">{s.map(([h, ps]) => <section key={h}><h2 className="mb-3 text-xl md:text-2xl">{h}</h2><div className="grid gap-3 text-neutral-300">{ps.map(p => <p key={p}>{p}</p>)}</div></section>)}</div>

export const Help = () => <Page t="Ayuda" d="Lo que más se pregunta sobre las compras y las entradas.">
  <div className="mt-8 divide-y divide-line border-y border-line">{[...FAQ, ['¿El QR funciona sin internet en la puerta?', 'Conviene tenerlo abierto antes de llegar. El QR se activa 6 horas antes del evento.'], ['¿Qué necesito llevar?', 'Tu QR y tu documento. En los eventos para mayores se controla la edad en la entrada.']].map(([q, a]) => <details key={q} className="group"><summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">{q}<ChevronDown className="flex-none transition group-open:rotate-180" size={20} /></summary><p className="max-w-[60ch] pb-5 text-neutral-300">{a}</p></details>)}</div>
  <div className="mt-8 flex flex-wrap gap-2"><A to="mis-entradas" className={cls('main')}>Ir a mis entradas</A><A to="arrepentimiento" className={cls('line')}>Cancelar una compra</A></div>
  <p className="mt-8 text-mute">La página está en prueba y todavía no hay un canal de atención. Cuando abra la venta, acá van a estar el contacto y el horario.</p></Page>

export const Terms = () => <Page t="Términos y condiciones"><Draft /><Doc s={[
  ['Quiénes somos', ['Nocheo es una plataforma donde recintos y productoras venden entradas para sus eventos. Titular: [nombre o razón social], CUIT [número], domicilio en [dirección].', 'Nocheo no organiza los eventos. Cada evento es responsabilidad de quien lo organiza, que figura en la página del evento.']],
  ['Precio y cargo por servicio', [`El precio que ves en la cartelera es el final e incluye el cargo por servicio de Nocheo, que en general es del ${FEE}%. Antes de pagar ves el detalle.`]],
  ['Tu entrada', ['Cada entrada tiene un QR que sirve para un solo ingreso. No compartas la imagen: entra la primera persona que lo muestre.', 'Podés transferirla o ponerla en reventa desde Mis entradas, hasta el precio que pagaste. Al hacerlo, tu QR se anula y se genera uno nuevo.', 'El organizador puede negar el ingreso si no cumplís la edad mínima o las condiciones del lugar que figuran en el evento.']],
  ['Arrepentimiento', ['Podés cancelar la compra dentro de los 10 días corridos de recibir la entrada o el comprobante, si avisás con al menos 24 horas de anticipación al evento. Se devuelve el total, con el cargo incluido, al mismo medio de pago.', 'Se hace desde el Botón de arrepentimiento, al pie de la página. Este derecho está previsto en el artículo 34 de la Ley 24.240 y en la Disposición 954/2025 de la Subsecretaría de Defensa del Consumidor.']],
  ['Cancelaciones y cambios', ['Si el evento se cancela, se devuelve el total, con el cargo incluido.', 'Si cambia de fecha, elegís entre conservar la entrada o pedir la devolución.']],
  ['Reclamos', ['Podés escribirnos a [mail de contacto]. También podés reclamar ante Defensa del Consumidor.']]]} /></Page>

export const Privacy = () => <Page t="Privacidad"><Draft /><Doc s={[
  ['Qué datos pedimos', ['Para comprar: nombre, mail, documento y, en eventos para mayores, fecha de nacimiento.', 'Para sumar un lugar: nombre, WhatsApp, mail, ciudad y datos del lugar.', 'En esta versión de prueba, los datos de las compras quedan solo en tu navegador. Los del formulario para lugares sí se guardan en nuestra base, para poder contactarte.']],
  ['Para qué los usamos', ['Para darte la entrada, controlar el ingreso, avisarte de cambios y responder tus consultas. No los vendemos.']],
  ['Quién los ve', ['El organizador del evento ve los datos de quienes compraron, solo para controlar el ingreso y avisar cambios. Usamos proveedores para guardar la base y publicar la página, que pueden tener servidores fuera de Argentina.']],
  ['Tus derechos', ['Podés pedir ver, corregir o borrar tus datos escribiendo a [mail de contacto]. El acceso es gratuito una vez cada seis meses, o antes si tenés un interés legítimo, según la Ley 25.326.', 'La Agencia de Acceso a la Información Pública controla el cumplimiento de esa ley y recibe las denuncias y los reclamos de quienes sientan afectados sus derechos.']]]} /></Page>
