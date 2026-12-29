import { make, type Env } from './core.ts'
const need = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'MP_CLIENT_ID', 'MP_CLIENT_SECRET', 'MP_WEBHOOK_SECRET', 'TOKEN_KEY', 'SITE_URL'] as const
const env = Object.fromEntries(need.map(k => { const v = Deno.env.get(k); if (!v) throw new Error('Falta configurar ' + k); return [k, v] })) as Env
Deno.serve(make(env))
