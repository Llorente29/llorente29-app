-- supabase/migrations/20261229T1045_x0jylo_lsr1_laboral_sin_retencion.sql
--
-- Anny · LSR1: 15 cuotas de gestión laboral (6 clientes) se facturan SIN retención, y en la nota de enero saldrían con ella.
--
-- El 19/12 (20261219T2305) la base de cada cuota se sacó de lo que cobra GoCardless suponiendo que todas llevan la retención de la ficha. En estas
-- 15 no es así: sus facturas de noviembre y diciembre son 10,00 + IVA = 12,10; 20,00 + IVA = 24,20 y 80,00 + IVA = 96,80, sin retención. Sumied
-- tiene 11,41, 22,83 y 91,32, que con el 15 % dan el mismo total. El cliente paga lo mismo; lo que está mal es el reparto entre base, IVA y
-- retención, que se vería en el aviso y saldría en la factura de enero. (De una de las 15 no hay factura reciente con la que compararla: es del
-- mismo importe, 24,20, que las de los demás.)
--
-- La retención se quita por servicio (conta_servicio.sin_retencion). «Gestión laboral» lo comparten las que sí la llevan, así que estas 15 pasan a
-- otro servicio con el mismo nombre, «sin retención», y su precio pasa a ser la base redonda. El servicio nuevo nace apagado (activo = false):
-- eso solo lo quita de las listas para elegir, donde saldría dos veces el mismo nombre; el cobro no mira «activo».
-- Las tarifas del cliente (conta_tarifa) no se tocan. No se toca GoCardless, ni recibos, ni facturas, ni avisos. Nada va a clientes.
-- Sin nombres ni identificadores de clientes aquí: el repositorio es público (T11). Lo de antes, entero, en conta_lsr1_respaldo.
--
-- Enero de 2027 de Anny está aprobado: el candado apunta el cambio (conta_cuota_cambio_tras_aprobar) y estos clientes esperan a que Julio vuelva a
-- aprobar, que ya hacía falta. Va ANTES de emitir las notas de enero.
--
-- LA GUARDA: tienen que ser 15 cuotas de 6 clientes con ficha de autónomo o empresa que retiene el 15 %, sin notas de 2027 numeradas. Al final comprueba que TODAS
-- las cuotas de Anny cobran lo mismo al céntimo cada mes de 12/2026 a 12/2027, cuota a cuota y cliente a cliente (Julio 25/12: «a ningún cliente se
-- le modifica el importe»), y que solo a esas 15 les cambia el reparto y se quedan con retención 0.
--
-- cambia: public.conta_linea, public.conta_servicio · prueba: supabase/staging/sql/20261229_lsr1_laboral_sin_retencion_prueba.sql
create table if not exists public.conta_lsr1_respaldo (tabla text not null, clave text not null, fila jsonb not null, guardado_at timestamptz not null default now(), primary key (tabla, clave));
alter table public.conta_lsr1_respaldo enable row level security;
revoke all on table public.conta_lsr1_respaldo from public, anon, authenticated;

do $$
declare
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_laboral constant uuid := 'befa09d6-2797-4f31-a31a-b911414c535b';
  v_nuevo uuid; v_n int; v_clientes int;
begin
  if not exists (select 1 from public.company where id = v_anny) then raise notice 'lsr1: esta base no tiene a Anny; no se cambia nada.'; return; end if;
  if exists (select 1 from public.conta_lsr1_respaldo) then raise notice 'lsr1: ya aplicada; no se repite.'; return; end if;
  perform set_config('conta.cuota_tanda', 'LSR1 · gestión laboral sin retención, como en sus facturas; el total no cambia', true);

  -- Lo que se cobra de cada cuota, cada mes, antes de tocar nada.
  create temporary table lsr1_antes on commit drop as
    select x.id, x.party_id, m.mes::date as mes, public._conta_gc_cargo_esperado(x.id, m.mes::date) as cargo
      from public.conta_linea x cross join generate_series(date '2026-12-01', date '2027-12-01', interval '1 month') m(mes)
     where x.company_id = v_anny;

  -- Las cuotas: base sacada con la retención, y la base redonda que da ese mismo cobro sin ella.
  create temporary table lsr1_cuota on commit drop as
    select x.id, x.party_id, b.nueva
      from public.conta_linea x
      join (values (11.41, 10.00, 12.10), (22.83, 20.00, 24.20), (91.32, 80.00, 96.80)) b (vieja, nueva, cobra) on b.vieja = x.importe_propio
      join public.conta_gc_suscripcion g on g.company_id = x.company_id and g.gc_id = x.suscripcion_gc_id and g.importe = b.cobra
      join public.customer_fiscal f on f.party_id = x.party_id and f.account_id = x.account_id
      join public.withholding_rate w on w.id = f.withholding_rate_id and w.code = 'profesional' and w.rate = 15
     where x.company_id = v_anny and x.servicio_id = v_laboral and x.tipo = 'cuota' and x.periodo = 'mes';
  select count(*), count(distinct party_id) into v_n, v_clientes from lsr1_cuota;
  if v_n <> 15 or v_clientes <> 6 then raise exception 'lsr1: hay % cuotas de % clientes y se midieron 15 de 6; no se cambia nada.', v_n, v_clientes; end if;
  select count(*) into v_n from public.conta_linea_precio_mes m join lsr1_cuota c on c.id = m.linea_id where m.quitado_at is null;
  if v_n > 0 then raise exception 'lsr1: % de estas cuotas tienen un precio puesto por meses; no se cambia nada.', v_n; end if;
  select count(*) into v_n from public.conta_recibo n where n.company_id = v_anny and n.mes >= '2027-01' and n.numero is not null;
  if v_n > 0 then raise exception 'lsr1: hay % notas de cargo de 2027 emitidas; no se cambia nada.', v_n; end if;

  insert into public.conta_lsr1_respaldo (tabla, clave, fila)
    select 'conta_linea', x.id::text, to_jsonb(x) from public.conta_linea x join lsr1_cuota c on c.id = x.id;

  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma, activo, incluye, sin_retencion, actividad_id, created_by_name)
    select s.account_id, s.company_id, 'gestion_laboral_sin_retencion', s.nombre, s.forma, false, coalesce(s.incluye, 'Nóminas y seguros sociales'), true, s.actividad_id, 'Laboral sin retención (LSR1)'
      from public.conta_servicio s where s.id = v_laboral and s.company_id = v_anny and s.clave = 'gestion_laboral' and s.forma = 'por_empleado'
    returning id into v_nuevo;
  if v_nuevo is null then raise exception 'lsr1: el servicio de gestión laboral no está como se midió; no se cambia nada.'; end if;

  update public.conta_linea x
     set servicio_id = v_nuevo, importe_propio = c.nueva, updated_at = now(), updated_by_name = 'Laboral sin retención (LSR1)'
    from lsr1_cuota c where c.id = x.id;

  -- La comprobación.
  create temporary table lsr1_despues on commit drop as
    select x.id, x.party_id, m.mes::date as mes, public._conta_gc_cargo_esperado(x.id, m.mes::date) as cargo
      from public.conta_linea x cross join generate_series(date '2026-12-01', date '2027-12-01', interval '1 month') m(mes)
     where x.company_id = v_anny;
  select count(*) into v_n from lsr1_antes a full join lsr1_despues d using (id, mes) where (a.cargo ->> 'cent') is distinct from (d.cargo ->> 'cent');
  if v_n > 0 then raise exception 'lsr1: cambiaría lo que se cobra en % cuotas y meses; no se cambia nada.', v_n; end if;
  select count(*) into v_n
    from (select party_id, mes, sum((cargo ->> 'cent')::bigint) as cent, count(*) as cuotas from lsr1_antes group by 1, 2) a
    full join (select party_id, mes, sum((cargo ->> 'cent')::bigint) as cent, count(*) as cuotas from lsr1_despues group by 1, 2) d using (party_id, mes)
   where (a.cent, a.cuotas) is distinct from (d.cent, d.cuotas);
  if v_n > 0 then raise exception 'lsr1: a % clientes y meses les cambiaría lo que pagan; no se cambia nada.', v_n; end if;
  select count(*) into v_n from lsr1_antes a join lsr1_despues d using (id, mes) where a.cargo is distinct from d.cargo and id not in (select id from lsr1_cuota);
  if v_n > 0 then raise exception 'lsr1: cambiaría el reparto de % cuotas de fuera; no se cambia nada.', v_n; end if;
  select count(*) into v_n from lsr1_despues d join lsr1_cuota c using (id) where coalesce((d.cargo ->> 'ret_cent')::int, 0) <> 0;
  if v_n > 0 then raise exception 'lsr1: % cuotas seguirían con retención; no se cambia nada.', v_n; end if;
  raise notice 'lsr1: 15 cuotas de 6 clientes, sin retención; nadie paga distinto.';
end $$;
