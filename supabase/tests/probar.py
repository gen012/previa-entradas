"""Prueba la base en un Postgres local: python3 supabase/tests/probar.py (usa PGHOST, PGPORT y PGUSER)."""
import subprocess as sp, pathlib, sys, uuid, json
from concurrent.futures import ThreadPoolExecutor as Pool
R = pathlib.Path(__file__).resolve().parents[1]; DB = 'previa_prueba'; bad = []
def psql(sql, db=DB, f=None):
    r = sp.run(['psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', '-d', db] + (['-f', str(f)] if f else ['-c', sql]), capture_output=True, text=True)
    return r.returncode == 0, (r.stdout if r.returncode == 0 else r.stderr).strip()
def q(sql):
    ok, o = psql(sql); assert ok, o + '\n' + sql; return o
def as_(who, sql, role=None): return psql(f"begin; set local role {role or ('authenticated' if who else 'anon')}; set local request.uid = '{who or ''}'; {sql}; commit;")
def chk(n, c, d=''):
    print(('ok   ' if c else 'FALLA'), n, '' if c else d); c or bad.append(n)
def yes(n, r, want=None): chk(n, r[0] and (want is None or r[1] == want), r[1])
def no(n, r, txt=''): chk(n, not r[0] and txt in r[1], r[1])
def empty(n, r): chk(n, r[0] and r[1] in ('', '0'), r[1])
psql(f'drop database if exists {DB}', 'postgres'); ok, o = psql(f'create database {DB}', 'postgres'); assert ok, o
for x in ('anon', 'authenticated', 'service_role'): psql(f'drop role if exists {x}', 'postgres')
for f in [R/'tests/entorno_local.sql', *sorted((R/'migrations').glob('*.sql'))]:
    ok, o = psql('', f=f); assert ok, (f, o)
def user(): return q("insert into auth.users default values returning id")
adm, own, oth, ana, beto = (user() for _ in range(5)); q(f"insert into platform_admins values ('{adm}')")
app = json.dumps(dict(name='Club Norte', kind='boliche', city='Salta', contact_name='Ana', phone='387 555 5555'))
no('sin sesión no se pide el alta', as_(None, f"select apply_venue('{app}')"))
r = as_(own, f"select apply_venue('{app}')"); yes('pedido de alta', r); V = r[1]
empty('un recinto pendiente no es público', as_(None, 'select count(*) from venues'))
empty('el contacto no lo ve otra persona', as_(oth, 'select count(*) from venue_contacts'))
no('el contacto no lo ve el público', as_(None, 'select * from venue_contacts'), 'permission denied')
no('el dueño no se aprueba solo', as_(own, f"select review_venue('{V}', true)"), 'Sin permiso')
no('ni cambia su cargo', as_(own, "update venues set fee_bps = 0"), 'permission denied')
no('nadie se hace administrador', as_(own, f"insert into platform_admins values ('{own}')"), 'permission denied')
no('nadie se suma a un equipo', as_(oth, f"insert into venue_members values ('{V}','{oth}','owner')"), 'permission denied')
def event(title, u=own, days='3 hours'): return as_(u, f"insert into events (venue_id,title,category,starts_at,ends_at) values ('{V}','{title}','fiesta',now()+interval '{days}',now()+interval '{days}'+interval '6 hours') returning id")
def tk(e, n, p, c, pos=0, after='false'): 
    r = as_(own, f"insert into ticket_types (event_id,name,price,capacity,position,after_previous) values ('{e}','{n}',{p},{c},{pos},{after}) returning id"); assert r[0], r[1]; return r[1]
no('otra persona no crea eventos del recinto', event('Trucho', oth), 'row-level security')
E = event('Primera')[1]; G = tk(E, 'General', 1000000, 10); L = tk(E, 'Última', 1500000, 5, 1, 'true')
no('sin aprobación no se publica', as_(own, f"select submit_event('{E}')"), 'todavía no está aprobado')
yes('la administración aprueba', as_(adm, f"select review_venue('{V}', true, 1200)"))
yes('el primer evento va a revisión', as_(own, f"select submit_event('{E}')"), 'review')
empty('en revisión no es público', as_(None, 'select count(*) from events'))
no('el recinto no se saltea la revisión', as_(own, "update events set status='published'"), 'permission denied')
no('ni la aprueba', as_(own, f"select review_event('{E}', true)"), 'Sin permiso')
yes('la administración lo aprueba', as_(adm, f"select review_event('{E}', true)")); yes('ya es público', as_(None, 'select count(*) from events'), '1')
E2 = event('Segunda')[1]; F = tk(E2, 'Libre', 0, 50); yes('el segundo sale directo', as_(own, f"select submit_event('{E2}')"), 'published')
no('el público no ve cuánto se vendió', as_(None, 'select sold from ticket_types'), 'permission denied')
no('ni otro recinto', as_(oth, f"select * from sales('{E}')"), 'Sin permiso')
def buy(u, e, *it): return as_(u, f"select reserve('{e}', '{json.dumps([dict(id=i, qty=n) for i, n in it])}', 'Ana Prueba', '30111222')")
no('no se compra sin sesión', buy(None, E, (G, 1)))
no('la tanda siguiente espera', buy(ana, E, (L, 1)), 'todavía no está')
no('más de 6', buy(ana, E, (G, 7)), 'inválida'); no('cantidad negativa', buy(ana, E, (G, -1)), 'inválida')
no('entradas de otro evento', buy(ana, E, (F, 1)), 'no existen'); no('mezcla de eventos', buy(ana, E, (G, 1), (F, 1)), 'no existen')
O = buy(ana, E, (G, 2)); yes('reserva', O); O = O[1]
yes('precio y cargo', as_(ana, 'select subtotal, fee, total from orders'), '2000000|240000|2240000')
no('una reserva por vez', buy(ana, E, (G, 1)), 'sin terminar'); empty('otra persona no ve la compra', as_(beto, 'select count(*) from orders'))
no('quien compra no confirma su pago', as_(ana, f"select confirm_payment('{O}','x',2240000)"), 'permission denied')
no('ni marca la compra como paga', as_(ana, "update orders set status='paid'"), 'permission denied')
pay = lambda o, ref, amt: as_(None, f"select confirm_payment('{o}','{ref}',{amt})", 'service_role')
no('importe distinto', pay(O, 'mp1', 1), 'no coincide'); yes('pago confirmado', pay(O, 'mp1', 2240000), 'paid')
with Pool(8) as p: list(p.map(lambda _: pay(O, 'mp1', 2240000), range(8)))
yes('aviso repetido no duplica', as_(ana, 'select count(*) from tickets'), '2')
no('la entrada no muestra el código en la lista', as_(own, 'select code from tickets'), 'permission denied')
T = as_(ana, 'select id from tickets limit 1')[1]; C = as_(ana, f"select ticket_code('{T}')"); yes('QR activo', C); C = C[1]
no('otra persona no saca mi QR', as_(beto, f"select ticket_code('{T}')"), 'No encontramos')
no('alguien ajeno no valida', as_(oth, f"select check_in('{E}','{C}')"), 'Sin permiso')
with Pool(10) as p: rs = list(p.map(lambda _: as_(own, f"select check_in('{E}','{C}')->>'ok'")[1], range(10)))
chk('mismo QR en 10 puertas a la vez: entra 1', rs.count('true') == 1, rs)
us = [user() for _ in range(40)]
with Pool(20) as p: rs = list(p.map(lambda u: buy(u, E, (G, 1)), us))
chk('40 personas por 8 lugares: compran 8', sum(r[0] for r in rs) == 8 and all('No quedan' in r[1] for r in rs if not r[0]), [r[1] for r in rs if not r[0]][:2])
yes('nunca se pasa del cupo', (True, q(f"select sold||'+'||held from ticket_types where id='{G}'")), '2+8')
late = [r[1] for r in rs if r[0]]; q(f"update orders set expires_at = now() - interval '1 minute' where id in ('{late[0]}','{late[1]}')")
yes('reserva vencida libera el lugar', buy(beto, E, (G, 1))); yes('pagó tarde y hay lugar', pay(late[0], 'mp2', 1120000), 'paid')
yes('pagó tarde y no hay lugar: devolver', pay(late[1], 'mp3', 1120000), 'refund_due')
yes('sin costo entrega al instante', buy(ana, E2, (F, 3))); yes('entradas gratis emitidas', as_(ana, f"select count(*) from tickets where event_id='{E2}'"), '3')
no('no se borra un evento con ventas', (lambda r: (r[0] and q(f"select count(*) from events where id='{E}'") != '1', r[1]))(as_(own, f"delete from events where id='{E}'")))
no('no se baja el cupo por debajo de lo vendido', as_(own, f"update ticket_types set capacity=1 where id='{G}'"), 'sin_sobreventa')
yes('cancelar evento', as_(own, f"select cancel_event('{E}')")); yes('todas las pagas quedan para devolver', (True, q(f"select count(*) from orders where event_id='{E}' and status in ('paid','pending')")), '0')
yes('entradas anuladas', (True, q(f"select count(*) from tickets where event_id='{E}' and status<>'void'")), '0')
pend = q(f"select id||'|'||total from orders where event_id='{E}' and status='expired' and payment_ref is null limit 1").split('|')
yes('pago que llega después de cancelar: devolver', pay(pend[0], 'mp9', pend[1]), 'refund_due')
yes('todas las tablas con permisos por fila', (True, q("select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity")), '0')
psql(f'drop database {DB}', 'postgres')
print('\nTodo pasó' if not bad else f'\n{len(bad)} fallas'); sys.exit(bool(bad))
