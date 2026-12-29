/* conexión con la base. La clave es la pública: lo que se puede leer o escribir lo deciden los permisos de la base */
const URL_ = 'https://ckjimcijbqfsbrmzylpy.supabase.co', KEY = 'sb_publishable_C46ldOcgGJ_Utt4aID3vWw_YE-KeLUd'
export class ApiError extends Error {}
export async function rpc<T>(fn: string, body: object = {}): Promise<T> {
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(12000) })
  const t = await r.text(), d = t ? JSON.parse(t) : null
  /* P0001 son los mensajes que escribimos nosotros, pensados para mostrarse */
  if (!r.ok) throw d?.code === 'P0001' ? new ApiError(d.message) : new Error(d?.message || r.statusText)
  return d as T
}
export type LiveEvent = { id: string; title: string; category: string; starts_at: string; ends_at: string; min_age: number; description: string; lineup: string[]; flyer_url: string | null; paused: boolean
  venue: { id: string; name: string; city: string; area: string; fee_bps: number }; tickets: { id: string; name: string; note: string; price: number; state: 'disponible' | 'agotada' | 'proxima'; few_left: number | null }[] }
