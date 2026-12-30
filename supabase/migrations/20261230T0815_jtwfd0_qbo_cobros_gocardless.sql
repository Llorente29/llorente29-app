-- supabase/migrations/20261230T0815_jtwfd0_qbo_cobros_gocardless.sql
--
-- QBO · DICIEMBRE: cuatro cobros de GoCardless que ya se cobraron y no estaban apuntados (1.155,88). Solo la empresa de QBO (58e574ec-…). Encargo de Julio, 30/12:
-- «adelanta todo lo que puedas aqui». Ni nombres de personas ni NIF aquí (T11).
--
-- Los cobros al día no los apuntan porque no tienen factura. Se apuntan como los demás cobros sin factura de diciembre (20261230T0130):
--   · 181,50 y 18,15 del 04/12, a la cuenta del cliente (43001006). Sin ingreso ni IVA: los llevará la factura cuando se emita.
--   · 500,00 del 04/12 y 456,23 del 28/12, provisión para un trámite de notaría: a la 555 de ese cliente (55500036), que es donde van en 2026 los suplidos (Julio, 29/12).
-- Cada asiento lleva la misma clave que le pondría el proceso de los cobros al día, y su fila de conta_gc_asiento lo señala: ni se repite ni vuelve a salir como pendiente.
-- La plataforma (57200002) a 31/12 pasa de -2.219,06 a -1.063,18.
--
-- PARA, sin tocar nada, si un cobro, una cuenta o el saldo no es lo medido el 30/12.
--
-- autorizo: 20261230T0815_jtwfd0_qbo_cobros_gocardless.sql (el encargo de Julio, 30/12).
-- destruye: update en conta_gc_asiento (cuatro filas que no tenían asiento), con su respaldo (conta_respaldo_jtwfd0_gc). No borra nada, no cambia ningún asiento que ya estuviera, no emite ni
--           cambia ninguna factura y no cobra nada a nadie. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se anula con su contraasiento.

create table if not exists public.conta_respaldo_jtwfd0_gc (
  gc_id    text primary key,
  antes    jsonb not null,
  at       timestamptz not null default now()
);
comment on table public.conta_respaldo_jtwfd0_gc is
  'QBO · cobros de GoCardless de diciembre sin factura (30/12): cómo estaban cuatro filas de conta_gc_asiento antes de la 20261230T0815. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_jtwfd0_gc enable row level security;
revoke all on public.conta_respaldo_jtwfd0_gc from public, anon, authenticated;

do $$
declare
  v_e       constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien   constant text := 'Claude (encargo de Julio, 30/12)';
  v_c public.company; r record; v_n int; v_r jsonb; v_id uuid; v_saldo numeric; v_mal text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · GoCardless: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  -- El mismo candado que los cobros al día: no corren a la vez.
  perform pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:' || v_e::text || ':2026-12', 0));
  if exists (select 1 from public.conta_respaldo_jtwfd0_gc) then raise exception 'QBO · GoCardless: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.' using errcode = 'QG001'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  create temp table _qg (gc_id text primary key, fecha date not null, importe numeric not null, cuenta text not null, tercero uuid not null, concepto text not null, porque text not null) on commit drop;
  insert into _qg values
    ('PM01Y0N99RQ6BV1CFX8JJP4PHB3A', '2026-12-04', 181.50, '43001006', '21bc2411-ce14-4fbb-8089-9c0181084958', 'Cobro de GoCardless, sin factura (04/12)',
      'Cobrado por GoCardless y sin factura todavía. A la cuenta del cliente, sin ingreso ni IVA: los llevará la factura cuando se emita.'),
    ('PM01Y0QHG6FZFGTMQBFAR6V09AH4', '2026-12-04', 18.15, '43001006', '21bc2411-ce14-4fbb-8089-9c0181084958', 'Cobro de GoCardless, sin factura (04/12)',
      'Cobrado por GoCardless y sin factura todavía. A la cuenta del cliente, sin ingreso ni IVA: los llevará la factura cuando se emita.'),
    ('PM01Y0MYS592W16VFG5A4DXWFZQK', '2026-12-04', 500.00, '55500036', 'e5d9f7c0-4921-4099-9341-8dae1d690636', 'Provisión de notaría, cobrada por GoCardless (04/12)',
      'Provisión para un trámite de notaría que aún no se ha facturado. A la 555 del cliente, donde están sus suplidos. Se factura al acabar.'),
    ('PM01Y2TNBS1EJVX9VFQ0DAFNMVRZ', '2026-12-28', 456.23, '55500036', 'e5d9f7c0-4921-4099-9341-8dae1d690636', 'Provisión de notaría, cobrada por GoCardless (28/12)',
      'Segunda parte de la provisión para un trámite de notaría que aún no se ha facturado. A la 555 del cliente, donde están sus suplidos. Se factura al acabar.');

  -- LA GUARDA: lo medido el 30/12. --------------------------------------------------------------------------------------------
  perform 1 from public.conta_gc_asiento a where a.company_id = v_e and a.clase = 'cobro' and a.gc_id in (select gc_id from _qg) order by a.gc_id for update;
  select count(*) into v_n from _qg k
    join public.conta_gc_asiento a on a.company_id = v_e and a.clase = 'cobro' and a.gc_id = k.gc_id and a.entry_id is null and a.factura_id is null and a.fecha = k.fecha and a.importe = k.importe
    join public.conta_gc_cobro c on c.company_id = v_e and c.gc_id = k.gc_id and c.estado in ('confirmed', 'paid_out') and c.devuelto_el is null and c.fecha = k.fecha and c.importe = k.importe
   where not exists (select 1 from public.conta_gc_cobro_factura f where f.company_id = v_e and f.gc_id in (k.gc_id, k.gc_id || ':reparto'))
     and not exists (select 1 from public.journal_entry j where j.company_id = v_e and j.source_id = md5(v_e::text || ':cobro:' || k.gc_id)::uuid);
  if v_n <> 4 then raise exception 'QBO · GoCardless: de los 4 cobros sin apuntar, % están como se midieron.', v_n using errcode = 'QG002'; end if;
  select count(*) into v_n from public.company_account a where a.company_id = v_e and a.code in ('57200002', '43001006', '55500036');
  if v_n <> 3 then raise exception 'QBO · GoCardless: falta alguna de las tres cuentas.' using errcode = 'QG003'; end if;
  -- Nadie los ha apuntado ya, ni a mano ni desde ERP10: el mismo importe entre la plataforma o el banco y la cuenta de ese cliente.
  select string_agg(k.concepto, ' · ') into v_mal from _qg k where exists (
    select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') join public.company_account a on a.id = l.company_account_id
     where (a.code in (k.cuenta, '43000635') and l.credit = k.importe) and j.entry_date >= date '2026-12-01');
  if v_mal is not null then raise exception 'QBO · GoCardless: puede que ya estén apuntados: %.', v_mal using errcode = 'QG004'; end if;

  insert into public.conta_respaldo_jtwfd0_gc (gc_id, antes) select a.gc_id, to_jsonb(a) from public.conta_gc_asiento a where a.company_id = v_e and a.clase = 'cobro' and a.gc_id in (select gc_id from _qg);

  -- LOS CUATRO ASIENTOS ----------------------------------------------------------------------------------------------------------
  for r in select * from _qg order by fecha, gc_id loop
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 4, 'concepto', r.concepto, 'source_type', 'customer_payment', 'source_id', md5(v_e::text || ':cobro:' || r.gc_id)::uuid,
                         'party_id', r.tercero, 'confianza', 'seguro', 'porque', r.porque),
      jsonb_build_array(jsonb_build_object('cuenta', '57200002', 'debe', r.importe, 'haber', 0, 'concepto', r.concepto, 'tercero_id', r.tercero),
                        jsonb_build_object('cuenta', r.cuenta, 'debe', 0, 'haber', r.importe, 'concepto', r.concepto, 'tercero_id', r.tercero)),
      null, v_quien, null);
    v_id := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_id, v_quien);
    if not exists (select 1 from public.journal_entry j where j.id = v_id and j.status = 'validado' and j.entry_date = r.fecha) then
      raise exception 'QBO · GoCardless: el asiento de % no queda validado en su fecha.', r.importe using errcode = 'QG005'; end if;
    update public.conta_gc_asiento a set entry_id = v_id, pendiente = '{}', cuenta = r.cuenta, nota = 'Cobrado sin factura: apuntado el 30/12. Al facturarlo, se aplica este asiento; no se apunta otro cobro.',
           preparado_en = now(), preparado_por_nombre = v_quien, al_dia = true
     where a.company_id = v_e and a.clase = 'cobro' and a.gc_id = r.gc_id;
  end loop;

  -- Lo que ha salido. ----------------------------------------------------------------------------------------------------------
  select count(*) into v_n from _qg k join public.conta_gc_asiento a on a.company_id = v_e and a.clase = 'cobro' and a.gc_id = k.gc_id and a.al_dia and cardinality(a.pendiente) = 0
    join public.journal_entry j on j.id = a.entry_id and j.status = 'validado' and j.source_id = md5(v_e::text || ':cobro:' || k.gc_id)::uuid;
  if v_n <> 4 then raise exception 'QBO · GoCardless: quedan apuntados % de 4.', v_n using errcode = 'QG006'; end if;
  if exists (select 1 from public._conta_cobros_que_esperan(v_e, date '2026-12-01') w where w.clave in (select 'cobro:' || gc_id from _qg)) then
    raise exception 'QBO · GoCardless: alguno sigue saliendo como pendiente.' using errcode = 'QG007'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.validated_by_name = v_quien and j.status = 'validado' and a.code = '57200002' and j.source_type = 'customer_payment';
  if v_saldo <> 1155.88 then raise exception 'QBO · GoCardless: a la plataforma van % y tenían que ser 1.155,88.', v_saldo using errcode = 'QG008'; end if;
  raise notice 'QBO · GoCardless: 4 cobros apuntados, 1.155,88.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
