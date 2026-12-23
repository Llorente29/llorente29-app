-- supabase/migrations/20261221T2015_n36bdu_qf3_qbo_enero_como_gocardless.sql
--
-- QBO · QF3: las cuotas de enero de 2027 de seis clientes cobran EXACTAMENTE lo que cobra hoy GoCardless (regla de Julio 19/12 22:17 y
-- 22:39: la cifra a cobrar es la de GoCardless al céntimo y se iguala sin preguntar; 21/12 20:00: «cada euro que falte o sobre es un
-- problema muy grave»). Medido 21/12 en producción con «Lo previsto del mes» (#1505): en QBO (58e574ec…) no cuadraban, además de las
-- dos fichas que faltan (van por su hilo):
--   1. Una «Gestoría mensual» a 121,00 € (tarifa) y GoCardless cobra 72,60 € → precio propio 72,60 (cuota 219ba960…).
--   2. Una «Servicios Contables - Fiscal» a 242,00 € (tarifa) y su suscripción cobra 217,80 € → precio propio 217,80 (cuota b4312f31…).
--   3. Cuatro cuotas con su suscripción de GoCardless CANCELADA → la cuota acaba (hasta = el último mes que cuenta, día 1): las dos que
--      GoCardless aún intentó cobrar en diciembre (af6084ca…, b92e23a4…), con diciembre; las dos que cobró por última vez en noviembre
--      (b9b2aca5…, 9423c361…), con noviembre. Así Sumied dice lo mismo que GoCardless también en diciembre.
--   4. Dos suscripciones de gestión laboral que GoCardless cobra (24,20 € y 12,10 €) sin cuota en Sumied → cuota nueva de «Gestión
--      laboral» desde 01/2027, atada a esa suscripción, con su importe. GoCardless no dice qué trabajador es: «Sin nombre en GoCardless»
--      hasta que el equipo lo ponga.
-- Las dos fichas que faltan (sin ficha en Sumied) van por su propio hilo. Sin nombres de clientes aquí: el repositorio es público (T11).
-- Las cuotas aprobadas tienen candado (CUO2): la tanda se identifica con conta.cuota_tanda = 'QF3' y queda apuntada.
-- Lo de antes se guarda entero en conta_qf3_respaldo para la vuelta atrás. Nada va a clientes; no toca GoCardless, recibos ni facturas.
--
-- LA GUARDA: cada fila se busca por su id Y su empresa, cliente y suscripción tal como se midieron; si alguna no está como se midió, para sin
-- cambiar nada. Al final comprueba que en esos seis clientes cada cuota viva en enero cobra al céntimo su suscripción activa, que ninguna
-- queda atada a una suscripción cancelada y que cada suscripción activa de sus clientes de GoCardless que cobra en enero tiene su cuota.
--
-- cambia: public.conta_linea · prueba: supabase/staging/sql/20261221_qf3_qbo_prueba.sql
create table if not exists public.conta_qf3_respaldo (tabla text not null, clave uuid not null, fila jsonb, nueva boolean not null default false, guardado_at timestamptz not null default now());
alter table public.conta_qf3_respaldo enable row level security;
revoke all on table public.conta_qf3_respaldo from public, anon, authenticated;

do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_laboral constant uuid := 'ec570974-35f4-4601-9e0c-dce4b988c28a';
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_qbo) then raise notice 'qf3: esta base no tiene a QBO; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_qf3_respaldo) then raise notice 'qf3: ya aplicada; no se repite.'; return; end if;

  -- 1–3 · Las cuotas que cambian, tal como se midieron: id, suscripción y estado de la suscripción.
  perform set_config('conta.cuota_tanda', 'QF3 · igual a GoCardless (Julio 19/12)', true);
  create temporary table qf3_cambio (id uuid primary key, sub text not null, estado text not null, propio numeric, hasta date) on commit drop;
  insert into qf3_cambio values
    ('219ba960-6f8b-4fd0-9c52-a49644740555', 'SB01K3NHEZQ9F4', 'active', 72.60, null),
    ('b4312f31-7ac7-4991-9986-004a7e669a3b', 'SB01M7MP63PZND3M7V8643FZJWW9', 'active', 217.80, null),
    ('b9b2aca5-94f6-4859-8843-cdc3c99553b7', 'SB01K3XVXEVVTE', 'cancelled', null, date '2026-11-01'),
    ('b92e23a4-be91-433f-8a60-89ad3cef26f3', 'SB001A0RB2E2HF', 'cancelled', null, date '2026-12-01'),
    ('af6084ca-f86a-4e4a-a2e9-5bbc630824f4', 'SB001AM8QHXC7D', 'cancelled', null, date '2026-12-01'),
    ('9423c361-dd7b-478c-a151-298a72419e32', 'SB01M153RF6FBWCC40819942JG27', 'cancelled', null, date '2026-11-01');
  select count(*) into v_n
    from qf3_cambio c
    join public.conta_linea x on x.id = c.id and x.company_id = v_qbo and x.suscripcion_gc_id = c.sub and x.hasta is null and x.importe_propio is null
    join public.conta_gc_suscripcion su on su.company_id = v_qbo and su.gc_id = c.sub and su.estado = c.estado
   where c.estado = 'cancelled' or su.importe = c.propio;
  if v_n <> 6 then raise exception 'qf3: solo % de las 6 cuotas están como se midieron; no se cambia nada.', v_n; end if;

  -- 4 · Las suscripciones de gestión laboral sin cuota, tal como se midieron.
  create temporary table qf3_nueva (sub text primary key, party uuid not null, importe numeric not null) on commit drop;
  insert into qf3_nueva values
    ('SB01MA4YBWC12KY5XWGHBT21SZXE', 'b3b86654-e310-406f-942f-5dda13443e9d', 24.20),
    ('SB01M350QDV8YXKV384BB321AJSZ', '3570aa46-5aa7-4c95-a1b0-cfea608e1b56', 12.10);
  select count(*) into v_n
    from qf3_nueva n
    join public.conta_gc_suscripcion su on su.company_id = v_qbo and su.gc_id = n.sub and su.estado = 'active' and su.importe = n.importe
    join public.conta_gc_cliente gc on gc.company_id = v_qbo and gc.gc_id = su.gc_cliente_id and gc.party_id = n.party
   where not exists (select 1 from public.conta_linea x where x.company_id = v_qbo and x.suscripcion_gc_id = n.sub);
  if v_n <> 2 then raise exception 'qf3: solo % de las 2 suscripciones sin cuota están como se midieron; no se cambia nada.', v_n; end if;
  if not exists (select 1 from public.conta_servicio where id = v_laboral and company_id = v_qbo and forma = 'por_empleado') then
    raise exception 'qf3: el servicio «Gestión laboral» de QBO no está como se midió; no se cambia nada.';
  end if;

  insert into public.conta_qf3_respaldo (tabla, clave, fila) select 'conta_linea', x.id, to_jsonb(x) from public.conta_linea x join qf3_cambio c on c.id = x.id;
  update public.conta_linea x set importe_propio = c.propio, updated_at = now(), updated_by_name = 'Igual a GoCardless (QF3, Julio 19/12)'
    from qf3_cambio c where c.id = x.id and c.estado = 'active';
  update public.conta_linea x set hasta = c.hasta, updated_at = now(), updated_by_name = 'Suscripción de GoCardless cancelada (QF3, Julio 19/12)'
    from qf3_cambio c where c.id = x.id and c.estado = 'cancelled';

  with ins as (
    insert into public.conta_linea (account_id, company_id, party_id, tipo, servicio_id, periodo, desde, importe_propio, empleado_nombre, detalle,
                                    origen, suscripcion_gc_id, created_by_name, updated_by_name)
    select su.account_id, v_qbo, n.party, 'cuota', v_laboral, 'mes', date '2027-01-01', n.importe, 'Sin nombre en GoCardless', 'Sin nombre en GoCardless',
           'gocardless', n.sub, 'Igual a GoCardless (QF3, Julio 19/12)', null
      from qf3_nueva n join public.conta_gc_suscripcion su on su.company_id = v_qbo and su.gc_id = n.sub
    returning id
  )
  insert into public.conta_qf3_respaldo (tabla, clave, fila, nueva) select 'conta_linea', id, null, true from ins;

  -- La comprobación, en los seis clientes, con el precio que lee el cobro (conta_linea_al_mes).
  create temporary table qf3_cli on commit drop as
    select distinct x.party_id from public.conta_linea x where x.id in (select id from qf3_cambio)
    union select party from qf3_nueva;
  select count(*) into v_n
    from public.conta_linea x
    join public.conta_gc_suscripcion su on su.company_id = x.company_id and su.gc_id = x.suscripcion_gc_id
   where x.company_id = v_qbo and x.party_id in (select party_id from qf3_cli) and x.tipo = 'cuota' and x.periodo = 'mes'
     and x.desde <= date '2027-01-31' and (x.hasta is null or x.hasta >= date '2027-01-01') and (x.baja_el is null or x.baja_el >= date '2027-01-01')
     and (su.estado <> 'active' or public.conta_linea_al_mes(x.id, date '2027-01-01') is distinct from su.importe);
  if v_n > 0 then raise exception 'qf3: después del cambio, % cuotas de esos clientes no cobran lo de GoCardless; no se cambia nada.', v_n; end if;
  select count(*) into v_n
    from public.conta_gc_suscripcion su
    join public.conta_gc_cliente gc on gc.company_id = su.company_id and gc.gc_id = su.gc_cliente_id
   where su.company_id = v_qbo and su.estado = 'active' and su.intervalo = 'monthly' and gc.party_id in (select party_id from qf3_cli)
     and not exists (select 1 from public.conta_linea x where x.company_id = v_qbo and x.suscripcion_gc_id = su.gc_id
                       and (x.hasta is null or x.hasta >= date '2027-01-01') and (x.baja_el is null or x.baja_el >= date '2027-01-01'));
  if v_n > 0 then raise exception 'qf3: después del cambio, % suscripciones mensuales activas de esos clientes siguen sin cuota; no se cambia nada.', v_n; end if;
end $$;
