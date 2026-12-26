-- supabase/migrations/20261225T1710_sbek8j_banco_anny_4t.sql
--
-- EL BANCO DE LA AUTÓNOMA, noviembre y diciembre de 2026. Solo una empresa (dc43e21d-…). Sin nombres, importes ni conceptos aquí (T11). Encargo de Julio,
-- 25/12: el 4T completo, conciliado y preparado para el cierre. Va detrás de la 1700, que arregla el casado de las remesas.
--
-- Va en estimación directa: conciliar es decir a qué factura del libro responde cada movimiento. NO entra ningún gasto ni ingreso nuevo en los libros (eso lo
-- aprueba una persona, Julio 13/12), no cambia ninguna factura y nada sale a clientes.
--   1 · DESHACE 3 que Sumied casó solo por tener el mismo importe y eran de otro mes: dos cobros quedan sin casar (su factura está en espera, orden de Julio) y
--       un recibo de teléfono pasa a «Por aprobar» con la factura de su mes.
--   2 · CASA los 2 cobros que sí pagan esas dos facturas (lo dice GoCardless: conta_gc_cobro_factura no los tiene en ninguna remesa).
--   3 · CASA las 5 remesas de GoCardless que faltaban.
--   4 · APARTA 4 que no son ni gasto ni ingreso: una devolución que es la suma de una factura y sus rectificativas, ya en el libro; un abono de un céntimo; y dos
--       traspasos de su sociedad, que son de la cuenta corriente entre las dos (Julio, 25/12: «ok igual», como hace un año). Su otro lado, en la 1720.
--   5 · Las comisiones de noviembre, dentro de la factura mensual de GoCardless, que ya está en el libro.
--
-- PARA, sin tocar nada, si algo no es lo medido el 25/12, o si al acabar cambia el número de apuntes de los libros.
--
-- autorizo: 20261225T1710_sbek8j_banco_anny_4t.sql (encargo de Julio, 25/12).
-- destruye: update en conta_banco_revision (el porqué de ocho filas) y, por sus funciones, las marcas de pagado de una factura. Con su respaldo
-- (conta_respaldo_sbek8j_banco). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261225T1710_sbek8j_banco_anny_4t.down.sql

create table if not exists public.conta_respaldo_sbek8j_banco (
  movement_id uuid primary key,
  paso        text not null check (paso in ('deshacer', 'casar', 'remesa', 'apartar', 'comision')),
  revision    jsonb,
  comision    jsonb,
  pago        jsonb,
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_sbek8j_banco is
  'Banco de la autónoma, 4T de 2026 (25/12): cómo estaban la revisión, la comisión y la marca de pagado de los movimientos que tocó la 20261225T1710. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_sbek8j_banco enable row level security;
revoke all on public.conta_respaldo_sbek8j_banco from public, anon, authenticated;

do $$
declare
  v_e     constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_quien constant text := 'Claude (encargo de Julio, 25/12)';
  -- Los mal casados: dos cobros y el recibo de teléfono (con la factura de su mes).
  v_cobro_a constant uuid := '2985972f-75cf-4d1f-b2ea-22d27d9b6336';
  v_cobro_b constant uuid := '7005b980-ddd0-4342-955d-2c5375cde708';
  v_tel     constant uuid := '0d627d28-cb85-414f-957f-514852f26713';
  v_tel_fra constant uuid := '27f5b13c-4f93-49e1-bd05-f2295f8c761d';
  -- Los que sí pagan esas dos facturas.
  v_bien_a  constant uuid := 'ac072a9c-69ff-45eb-9f3b-e501d71979c8';
  v_bien_b  constant uuid := '316c623e-57e2-4e22-b795-38c760b1a909';
  v_fra_a   constant uuid := '255fea99-9a01-4955-88cd-ca84d520ae09';
  v_fra_b   constant uuid := '3bde204b-297f-4e1e-8cb3-e92c7f26c351';
  v_remesas constant uuid[] := array['b5292024-16d2-4eab-bdf9-7015b80b18d0', '99260d98-e852-43b0-8e16-9d5e199d20ad', '235d3f77-30b0-4aa8-b54b-587dd4bab314',
                                     'fd6b0572-66d2-484b-9d8f-a1a83fe8b163', 'cff1b6dc-350f-46a9-a96d-1efabe68a9e5']::uuid[];
  v_dev     constant uuid := 'e4b1628f-8926-4fec-a4bc-1f44eeb8750f';
  v_dev_fra constant uuid := '121f73fa-6c21-4f99-a010-8f9f5f6ebbf0';
  v_centimo constant uuid := '691cd154-70cd-4870-a7a0-b0b19f311a06';
  v_tras    constant uuid[] := array['a742195e-f585-40c6-b049-1d0fb37b9334', '8f48d931-36dd-4c2f-a889-38c598a687ce']::uuid[];
  v_todos uuid[]; v_casar jsonb; v_r jsonb; v_libro text; v_libro2 text; v_n int; v_suma numeric; v_nums text; v_grupo text;
begin
  if not exists (select 1 from public.company where id = v_e) then raise notice 'Banco 4T 25/12: aquí no está esa empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_sbek8j_banco) then raise exception 'Banco 4T 25/12: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('sumied.alta_bloque_empresa', v_e::text, true);  -- el pase del servidor para las funciones del libro, solo en esta transacción
  v_todos := v_remesas || v_tras || array[v_cobro_a, v_cobro_b, v_tel, v_bien_a, v_bien_b, v_dev, v_centimo];

  -- Lo medido el 25/12.
  perform 1 from public.bank_movement where id = any(v_todos) for update;
  select count(*) into v_n from public.bank_movement where id = any(v_todos) and company_id = v_e and op_date between date '2026-11-01' and date '2026-12-24' and status <> 'posible_repetido';
  if v_n <> 14 then raise exception 'Banco 4T 25/12: de los 14 movimientos hay %. No se toca nada.', v_n; end if;
  select count(*) into v_n from public.conta_banco_revision where movement_id in (v_cobro_a, v_cobro_b, v_tel) and estado = 'casado' and fuente = 'sumied' and gc_payout_id is null
     and documento_ids in (array[v_fra_a], array[v_fra_b], array['77ef5432-473c-489c-9e61-886a430d8c40'::uuid]);
  if v_n <> 3 then raise exception 'Banco 4T 25/12: los 3 mal casados no están como se midieron (%). No se toca nada.', v_n; end if;
  if exists (select 1 from public.conta_banco_revision where movement_id = any(v_remesas || v_tras || array[v_bien_a, v_bien_b, v_dev, v_centimo])) then
    raise exception 'Banco 4T 25/12: alguno de los que faltaban ya está revisado. No se toca nada.';
  end if;
  if not exists (select 1 from public.supplier_invoice where id = v_tel_fra and company_id = v_e and discarded_at is null and status = 'en_revision'
                   and grand_total = (select -amount from public.bank_movement where id = v_tel))
     or exists (select 1 from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = v_tel_fra) then
    raise exception 'Banco 4T 25/12: la factura del teléfono no está como se midió. No se toca nada.';
  end if;
  -- La devolución: una factura y sus rectificativas del mismo día y el mismo cliente, en el libro, suman lo que salió del banco.
  select sum(x.total), string_agg(x.factura, ', ' order by x.numero) into v_suma, v_nums
    from public.conta_estimacion_emitida x join public.conta_estimacion_emitida f on f.id = v_dev_fra and x.company_id = f.company_id and x.fecha = f.fecha and x.cliente_nif = f.cliente_nif
   where x.company_id = v_e;
  if v_suma is distinct from (select amount from public.bank_movement where id = v_dev) then raise exception 'Banco 4T 25/12: la devolución no suma con sus facturas. No se toca nada.'; end if;
  select jsonb_agg(jsonb_build_object('movimiento', m.id, 'payout', p.gc_id)), count(*) into v_casar, v_n
    from public.bank_movement m join public.conta_gc_payout p on p.company_id = v_e and p.estado = 'paid' and p.importe = m.amount and abs(p.llegada - m.op_date) <= 4
   where m.id = any(v_remesas);
  if v_n <> 5 then raise exception 'Banco 4T 25/12: las 5 remesas dan % parejas. No se toca nada.', v_n; end if;

  -- Los libros, antes: ni un apunte más ni uno menos.
  v_libro := (select count(*) || '·' || coalesce(sum(numero), 0) from public.conta_estimacion_grupo where company_id = v_e) || '|' || (select count(*) from public.conta_otro_movimiento where company_id = v_e)
    || '|' || (select count(*) || '·' || coalesce(sum(total), 0) from public.conta_estimacion_emitida where company_id = v_e)
    || '|' || (select count(*) || '·' || coalesce(sum(total), 0) from public.customer_invoice where company_id = v_e);

  insert into public.conta_respaldo_sbek8j_banco (movement_id, paso, revision, pago)
  select v.movement_id, 'deshacer', to_jsonb(v), (select to_jsonb(g) from public.conta_estimacion_grupo g where v.documento = 'recibida' and g.documento = 'recibida' and g.documento_id = v.documento_ids[1])
    from public.conta_banco_revision v where v.movement_id in (v_cobro_a, v_cobro_b, v_tel);
  insert into public.conta_respaldo_sbek8j_banco (movement_id, paso)
  select x, 'remesa' from unnest(v_remesas) x union all select v_bien_a, 'casar' union all select v_bien_b, 'casar' union all select v_dev, 'apartar' union all select v_centimo, 'apartar' union all select t, 'apartar' from unnest(v_tras) t;
  insert into public.conta_respaldo_sbek8j_banco (movement_id, paso, comision)
  select c.movement_id, 'comision', to_jsonb(c) from public.conta_banco_comision c where c.company_id = v_e and c.fecha between date '2026-11-01' and date '2026-12-31';

  -- 1 · Deshacer. Quedan «sin casar»: Sumied no los vuelve a casar solo.
  perform public.conta_banco_est_deshacer(v_e, null, array[v_cobro_a, v_cobro_b, v_tel]);
  update public.conta_banco_revision set quien_nombre = v_quien,
         porque = 'Cobrado y sin factura: la que tenía es la del mes anterior, que pagó otro ingreso. La de este mes está en espera (Julio): no se emite sin su sí.'
   where movement_id in (v_cobro_a, v_cobro_b);
  -- El recibo de teléfono, con la factura de su mes: entra en el libro cuando la apruebe una persona.
  select grupo into v_grupo from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = '77ef5432-473c-489c-9e61-886a430d8c40';
  update public.conta_banco_revision set estado = 'por_aprobar', fuente = 'sumied', documento = 'recibida', documento_ids = array[v_tel_fra], quien_nombre = v_quien, cuando = now(),
         propuesta = jsonb_strip_nulls(jsonb_build_object('salida', 'gasto', 'destino', 'recibida', 'documento_id', v_tel_fra, 'grupo', v_grupo)),
         porque = 'Es el recibo de la factura de este mes, que está en revisión (estaba casado con la de septiembre). Entra en el libro al aprobarla; no se crea otro gasto.'
   where movement_id = v_tel;

  -- 2 y 4 · Casar los dos cobros con sus facturas y apartar los cuatro que no son gasto ni ingreso.
  perform public.conta_banco_est_procesar(v_e, jsonb_build_array(
    jsonb_build_object('movimiento', v_bien_a, 'accion', 'buscar', 'documento', 'emitida', 'facturas', jsonb_build_array(v_fra_a)),
    jsonb_build_object('movimiento', v_bien_b, 'accion', 'buscar', 'documento', 'emitida', 'facturas', jsonb_build_array(v_fra_b)),
    jsonb_build_object('movimiento', v_dev, 'accion', 'no_gasto'),
    jsonb_build_object('movimiento', v_centimo, 'accion', 'no_ingreso'),
    jsonb_build_object('movimiento', v_tras[1], 'accion', 'no_ingreso'),
    jsonb_build_object('movimiento', v_tras[2], 'accion', 'no_ingreso')), null, v_quien);
  update public.conta_banco_revision set porque = 'Devolución a un cliente: es la suma de una factura y sus rectificativas, que ya están en el libro (' || v_nums || '). No es un gasto.' where movement_id = v_dev;
  update public.conta_banco_revision set porque = 'Abono de un céntimo, sin factura. No va al libro.' where movement_id = v_centimo;
  update public.conta_banco_revision set porque = 'Traspaso de su sociedad, de la cuenta corriente entre las dos (Julio, 25/12). No es una venta: no va al libro.' where movement_id = any(v_tras);

  -- 3 · Las cinco remesas.
  v_r := public.conta_banco_est_remesas_casar(v_e, v_casar);
  if (v_r ->> 'casadas')::int <> 5 then raise exception 'Banco 4T 25/12: de las 5 remesas casan %: %', v_r ->> 'casadas', v_r -> 'saltadas'; end if;

  -- 5 · Las comisiones con su factura mensual.
  perform public.conta_banco_est_comisiones_factura(v_e, date '2026-11-01', date '2026-12-31');
  if exists (select 1 from public.conta_banco_comision where company_id = v_e and fecha between date '2026-11-01' and date '2026-11-30' and estado <> 'en_factura') then
    raise exception 'Banco 4T 25/12: queda alguna comisión de noviembre fuera de la factura de GoCardless.';
  end if;

  -- Cómo queda.
  select count(*) into v_n from public.conta_banco_revision where movement_id = any(v_remesas || array[v_bien_a, v_bien_b]) and estado = 'casado';
  if v_n <> 7 then raise exception 'Banco 4T 25/12: de los 7 que se casan quedan %.', v_n; end if;
  v_libro2 := (select count(*) || '·' || coalesce(sum(numero), 0) from public.conta_estimacion_grupo where company_id = v_e) || '|' || (select count(*) from public.conta_otro_movimiento where company_id = v_e)
    || '|' || (select count(*) || '·' || coalesce(sum(total), 0) from public.conta_estimacion_emitida where company_id = v_e)
    || '|' || (select count(*) || '·' || coalesce(sum(total), 0) from public.customer_invoice where company_id = v_e);
  if v_libro2 is distinct from v_libro then raise exception 'Banco 4T 25/12: los libros han cambiado (% → %).', v_libro, v_libro2; end if;
  perform set_config('sumied.alta_bloque_empresa', '', true);
  raise notice 'Banco 4T 25/12: 7 casados, 4 apartados, 2 en espera de factura y 1 por aprobar. Los libros, igual.';
end $$;
