-- supabase/migrations/20261229T2010_pckqu4_qbo_gasto_sin_factura.sql
--
-- QBO · 14 COMPRAS PEQUEÑAS QUE SE LLEVAN A GASTO SIN FACTURA (329,16 €). Solo la empresa de QBO (58e574ec-…).
-- Julio, 29/12, en la tarjeta «¿Cierro 14 compras pequeñas de QBO (329,16 €) como gasto sin factura?»: «Sí, a gasto sin factura».
--
-- Qué hace: comida 229,68 (5), taxi 30,50, Uber 42,70 (3 viajes y un ajuste de 1,36 a favor), música 23,98 (2) y Waylet 2,30 (2).
--   E · 7 de octubre que el libro ya tenía por el total (traídos de ERP10): se enlazan con su asiento.
--   Y · 2 que ya estaban conciliados por el total: solo dicen que no llevan factura.
--   N · 5 que faltaba apuntar (46,36): los 3 viajes a la 62900015 y los 2 de Waylet a la 62800004, por el total, sin descontar el IVA.
--
-- NO toca nada de antes del 01/10, ni ningún asiento traído de ERP10, ni el IVA.
-- PARA, sin tocar nada, si un movimiento o un asiento no está como se midió el 29/12; si uno de los que se apuntan puede estar ya en los libros o en una factura sin
-- pagar (la regla de oro, Julio 22/12); o si no suma. La segunda vez, también para.
--
-- autorizo: 20261229T2010_pckqu4_qbo_gasto_sin_factura.sql (Julio, 29/12: «Sí, a gasto sin factura»).
-- destruye: update en bank_movement (el núcleo de conciliar). No borra nada. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace en Bancos.

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_banco constant uuid := '0094f430-89a8-45b4-b115-bbae8f4cbda1';
  v_quien constant text := 'Claude (encargo de Julio, 29/12)';
  v_c public.company; r record; v_n int; v_suma numeric; v_mal text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · sin factura 29/12: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  create temp table _sf on commit drop as
  select * from (values
    ('bbeeccbe-37b4-4c29-af26-4e23cbbb04af'::uuid, date '2026-10-02', -25.65, 'E', '62900016', '31fcd5b9-8aaf-4a2b-8154-c607c40c314e'::uuid, null::text),
    ('2fbd9255-42c9-46e3-982c-6bb7cc582aa8', '2026-10-04', -54.69, 'E', '62900016', '2110843d-1f51-4fd4-8ff5-6b238b82d0b3', null),
    ('1634abc3-c86b-4d94-9122-0e57d5b3ec95', '2026-10-12', -55.99, 'E', '62900016', 'b702b645-4835-4df7-9615-8ffde5d1ec48', null),
    ('8f34acd0-679f-4984-9a22-1412b13f9088', '2026-10-13', -55.39, 'E', '62900016', '0cfc0fb7-4987-45e8-af72-9c7c625d43c0', null),
    ('ad3dd67f-3121-4fb8-802d-46fcf65692f7', '2026-10-14', -37.96, 'E', '62900016', '94bfdd31-1935-4ca3-8024-3b469bd92815', null),
    ('7929c240-4e34-42b2-a044-846ae86a14a6', '2026-10-13',   1.36, 'E', '62900015', '3b9a6d43-7d77-4b1e-a496-01b98510c24c', null),
    ('4ee39fc6-79ae-4b2c-9954-611addaa5e8b', '2026-10-16', -30.50, 'E', '62900015', '1906fc70-ca2a-40ed-bd86-e322b095742b', null),
    ('b7a818a4-378e-4a49-9d3d-dd279a317e4b', '2026-10-28', -11.99, 'Y', '62900007', 'd5b9b100-4b63-4ae4-80e4-5ceebcc4f0ae', null),
    ('e161e1a0-9b2c-4b12-a5bc-39b6773fe906', '2026-11-28', -11.99, 'Y', '62900007', 'a4eb4e92-82e3-42fb-bd6d-cc0af18158a8', null),
    ('601855e5-cb48-45a1-a768-f5fe2b36f89a', '2026-11-04', -13.97, 'N', '62900015', null, 'Viaje de Uber'),
    ('a0cd2385-0f32-4644-812f-42973b439f22', '2026-11-21', -16.11, 'N', '62900015', null, 'Viaje de Uber'),
    ('b7fd8fcc-a0ff-4bff-a8d0-9a81ef3a19fc', '2026-12-15', -13.98, 'N', '62900015', null, 'Viaje de Uber'),
    ('a8877b74-c92c-4efa-874f-f8fe2d23ae54', '2026-11-24',  -1.15, 'N', '62800004', null, 'Cargo de Waylet'),
    ('29ff7cc5-26ff-43a8-a652-fa543b8c47b4', '2026-11-25',  -1.15, 'N', '62800004', null, 'Cargo de Waylet')
  ) t(id, fecha, importe, grupo, cuenta, asiento, concepto);

  -- LA GUARDA: lo medido el 29/12. ---------------------------------------------------------------------------------------
  perform 1 from public.bank_movement b where b.id in (select id from _sf) order by b.id for update;
  select count(*), sum(b.amount) into v_n, v_suma from _sf k join public.bank_movement b on b.id = k.id
   where b.company_id = v_e and b.treasury_account_id = v_banco and b.op_date = k.fecha and b.amount = k.importe
     and case k.grupo when 'E' then b.status = 'antes_corte_sin_pareja' when 'Y' then b.status = 'casado' else b.status in ('por_aclarar', 'propuesto') and not b.before_cutover end
     and case k.grupo when 'Y' then exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo' and m.journal_entry_id = k.asiento)
              else not exists (select 1 from public.bank_match m where m.movement_id = b.id and m.status = 'vivo') end;
  if v_n <> 14 or v_suma <> -329.16 then raise exception 'QBO · sin factura 29/12: de los 14 movimientos están como se midieron % (%).', v_n, v_suma; end if;
  if exists (select 1 from public.conta_justificante_revision x where x.movement_id in (select id from _sf)) then
    raise exception 'QBO · sin factura 29/12: alguno ya dice qué documento tiene (¿ya aplicada?). No se toca nada.';
  end if;
  -- Los 9 que ya estaban en los libros: por el total contra su gasto, sin IVA; y los 7 de octubre, sin conciliar con otro.
  select count(*) into v_n from _sf k join public.journal_entry j on j.id = k.asiento and j.company_id = v_e and j.status = 'validado' and j.entry_date = k.fecha
   where (select count(*) = 2 and bool_and(case a.code when '57200000' then l.debit - l.credit = k.importe when k.cuenta then l.debit - l.credit = -k.importe else false end)
            from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id)
     and (k.grupo = 'Y' or not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo'));
  if v_n <> 9 then raise exception 'QBO · sin factura 29/12: de los 9 asientos que ya estaban valen %.', v_n; end if;
  -- La regla de oro, para los 5 que se apuntan: ni un asiento suelto por ese importe a diez días o menos, ni una factura sin pagar.
  select string_agg(k.fecha || ' ' || k.importe, ', ') into v_mal from _sf k where k.grupo = 'N' and (
       exists (select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                where j.company_id = v_e and j.status in ('propuesto', 'borrador', 'validado') and a.code in ('57200000', '57200001') and l.debit - l.credit = k.importe
                  and j.entry_date between k.fecha - 10 and k.fecha + 10 and not exists (select 1 from public.bank_match m where m.journal_entry_id = j.id and m.status = 'vivo'))
    or exists (select 1 from public.supplier_invoice i where i.company_id = v_e and i.grand_total = -k.importe and i.discarded_at is null and i.paid_at is null
                and i.status not in ('anulada', 'pagada', 'descartada') and i.invoice_date between k.fecha - 60 and k.fecha + 60));
  if v_mal is not null then raise exception 'QBO · sin factura 29/12: puede que ya estén apuntados: %.', v_mal; end if;
  create temp table _sf_saldo on commit drop as
  select z.code, z.cambia, a.id, (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                                   where l.company_account_id = a.id and j.status in ('validado', 'anulado')) antes
    from (values ('57200000', -46.36), ('62900015', 44.06), ('62800004', 2.30), ('62900016', 0.00), ('62900007', 0.00)) z(code, cambia)
    join public.company_account a on a.company_id = v_e and a.code = z.code;
  if (select count(*) from _sf_saldo) <> 5 or (select sum(cambia) from _sf_saldo) <> 0 then raise exception 'QBO · sin factura 29/12: falta alguna cuenta o no suma.'; end if;

  -- 1 · ENLAZAR LOS 7 DE OCTUBRE Y APUNTAR LOS 5 -----------------------------------------------------------------------------
  for r in select * from _sf where grupo in ('E', 'N') order by fecha, id loop
    perform public._bank_casar_nucleo(r.id,
      case when r.grupo = 'E' then jsonb_build_object('tipo', 'asiento', 'entry_id', r.asiento)
           else jsonb_build_object('tipo', 'cuenta', 'concepto', r.concepto, 'lineas', jsonb_build_array(jsonb_build_object('cuenta', r.cuenta, 'importe', abs(r.importe)))) end,
      'seguro',
      case when r.grupo = 'E' then 'Ya estaba apuntado por el mismo importe: se enlaza, no se apunta otra vez.'
           else 'Gasto sin factura: a la ' || r.cuenta || ', el importe entero, sin descontar el IVA. Lo decidió Julio el 29/12.' end,
      '[]'::jsonb, 'folvy', null);
  end loop;

  -- 2 · POR QUÉ NO LLEVAN FACTURA ------------------------------------------------------------------------------------------
  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, motivo, asiento, quien, el)
  select k.id, v_c.account_id, v_e, 'no_lleva', 'Ninguno: se lleva a gasto sin factura', 'Gasto pequeño sin factura, sin descontar el IVA (Julio, 29/12)', m.journal_entry_id, v_quien, now()
    from _sf k join public.bank_match m on m.movement_id = k.id and m.status = 'vivo';

  -- Lo que ha salido. -----------------------------------------------------------------------------------------------------
  select count(*) into v_n from _sf k join public.bank_movement b on b.id = k.id and b.status = 'casado' join public.bank_match m on m.movement_id = k.id and m.status = 'vivo'
    join public.journal_entry j on j.id = m.journal_entry_id and j.status = 'validado' and j.entry_date = k.fecha and (k.asiento is null or j.id = k.asiento)
    join public.conta_justificante_revision x on x.movement_id = k.id and x.estado = 'no_lleva' and x.asiento = j.id;
  if v_n <> 14 then raise exception 'QBO · sin factura 29/12: quedan cerrados % de 14.', v_n; end if;
  select string_agg(z.code || ' ' || (z.hay - z.antes), ', ') into v_mal from (
    select s.*, (select coalesce(sum(l.debit - l.credit), 0) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
                  where l.company_account_id = s.id and j.status in ('validado', 'anulado')) hay from _sf_saldo s) z where z.hay - z.antes <> z.cambia;
  if v_mal is not null then raise exception 'QBO · sin factura 29/12: hay cuentas que cambian otra cosa: %.', v_mal; end if;
  raise notice 'QBO · sin factura 29/12: 14 movimientos cerrados (329,16), 5 de ellos apuntados ahora (46,36).';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
