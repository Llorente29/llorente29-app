-- supabase/migrations/20261225T2030_wloerj_frango_ventas_primer_semestre.sql
--
-- FRANGO 2026 · BLOQUE 4, PUNTO I1: LAS VENTAS DE ENERO A JUNIO QUE NO SE REGISTRARON. Solo la empresa bd73d3ae-… (1557 en ERP10).
-- Julio, 23/12 16:22: contabilidad «perfecta y sin fisuras»; lo que afecte a impuesto, solo con fecha del 4T. Por eso entra entera el 01/10/2026: el 303
-- del 1T y el del 2T están presentados y no se tocan.
--
-- De dónde sale (con IVA; todo al 10 %). Caja de Revo, cierres de turno del 01/01 al 30/06, frente a las facturas de venta de los libros (que suman lo mismo
-- que las casillas 04 y 06 de los dos 303: 412.047,38 de base y 41.204,71 de cuota):
--                                          Revo         en libros      falta
--   plataformas (Deliverect)            329.840,54     329.840,54         0,00
--   tarjeta                             120.157,64     108.399,59    11.758,05
--   efectivo                             30.273,90      15.011,96    15.261,94
--   Too Good To Go                        8.356,40           0,00     8.356,40
--   plataformas tecleadas a mano          2.613,96           0,00     2.613,96   (el 25/05 Deliverect no entró en todo el día; más cinco días sueltos)
--   consumo de empleados                    103,35           0,00       103,35
--   TOTAL                               491.345,79     453.252,09    38.093,70   → base 34.630,64 + IVA 3.463,06
-- La tarjeta es un NETO: mayo y junio están sin apuntar (39.575,20) y de enero a abril los libros llevan 27.817,15 de más que la caja de Frango (casi todo, cobros
-- con tarjeta de Prosperidad en su banco). Lo ya declarado no se toca: se añade solo la diferencia. 39.575,20 − 27.817,15 = 11.758,05.
-- Aparte, 223,76 de invitaciones: no son venta y no entran (Julio, 22/12 12:03).
--
-- Qué hace: UN asiento nuevo, el 01/10/2026, al cliente genérico donde la otra gestoría llevó todas las ventas y todos los cobros de esos meses (43000000);
-- repartir esos cobros por plataforma y caja es el bloque 5. En el libro de IVA, una simplificada a consumidor final (F2): no hay un rango de tickets que
-- poner, porque lo que falta es una diferencia entre totales. Sale solo a ERP10. No se borra ni se cambia nada más.
--
-- PARA, sin tocar nada, si las ventas de los libros no son las medidas el 25/12, si ya hay una venta así, o si no sale a ERP10 como factura.
--
-- autorizo: 20261225T2030_wloerj_frango_ventas_primer_semestre.sql (Julio, 23/12 16:22; 19/12 17:58: los hilos aplican solos).
-- destruye: nada. Un asiento nuevo; el update es de su propia línea del libro de IVA. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace con otro asiento.

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e      constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_quien  constant text := 'Claude (encargo de Julio, 25/12)';
  v_doc    constant text := 'REVO-1S-2026';
  v_c public.company; v_entry uuid; v_n int; v_txt text; v_tipo uuid; v_lineas jsonb; v_p jsonb;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'Frango · ventas 1S: aquí no está la empresa: nada que hacer.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- LA GUARDA -------------------------------------------------------------------------------------------------------------
  -- Las ventas al 10 % de enero a junio, las medidas: 29 asientos, 412.047,38 de base, 41.204,71 de cuota y 453.252,09 a clientes.
  select count(distinct j.id) || ' ' || sum(l.credit - l.debit) filter (where a.code like '705%') || ' ' || sum(l.credit - l.debit) filter (where a.code = '47700010')
         || ' ' || sum(l.debit - l.credit) filter (where a.code = '43000000')
    into v_txt
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and j.voided_at is null and j.entry_date between date '2026-01-01' and date '2026-06-30'
     and exists (select 1 from public.journal_line x join public.company_account b on b.id = x.company_account_id where x.entry_id = j.id and b.code = '47700010')
     and exists (select 1 from public.journal_line x join public.company_account b on b.id = x.company_account_id where x.entry_id = j.id and b.code like '705%');
  if v_txt is distinct from '29 412047.38 41204.71 453252.09' then raise exception 'Frango · ventas 1S: las ventas de los libros no son las del 25/12: %', v_txt; end if;
  -- La regla de oro: ni con ese documento, ni por su total, ni otra venta al 10 % metida a mano en 2026.
  if exists (select 1 from public.journal_entry j where j.company_id = v_e and j.status <> 'anulado' and j.document_ref = v_doc)
     or exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status <> 'anulado' where l.company_id = v_e and 38093.70 in (l.debit, l.credit))
     or exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status <> 'anulado' and j.source_type = 'manual' and j.entry_date >= date '2026-01-01'
                  join public.company_account a on a.id = l.company_account_id and a.code = '47700010' where l.company_id = v_e) then
    raise exception 'Frango · ventas 1S: ya hay una venta así. No se toca nada.';
  end if;
  if public.conta_iva_presentado(v_e, date '2026-10-01') is not null then raise exception 'Frango · ventas 1S: el 4T ya está presentado.'; end if;
  select id into v_tipo from public.tax_rate where id = '79d77d54-606c-4395-b968-02a99eb64dc3' and rate = 10 and treatment = 'taxed';
  if v_tipo is null then raise exception 'Frango · ventas 1S: no está el tipo del 10 %%.'; end if;

  -- EL ASIENTO ------------------------------------------------------------------------------------------------------------
  select jsonb_agg(jsonb_build_object('cuenta', c, 'debe', d, 'haber', h, 'comun', true, 'concepto', t, 'documento', v_doc,
                                      'iva', case when c = '47700010' then jsonb_build_object('tipo_id', v_tipo, 'base', 34630.64, 'libro', 'issued', 'facturas', 1) end) order by o)
    into v_lineas
    from (values
      (1, '43000000', 38093.70, 0,        'Ventas de enero a junio de 2026 sin registrar, según Revo'),
      (2, '70500000', 0,        10689.14, 'Local · tarjeta (neto)'),
      (3, '70500000', 0,        13874.49, 'Local · efectivo'),
      (4, '70500000', 0,        7596.73,  'Local · Too Good To Go'),
      (5, '70500000', 0,        93.95,    'Local · consumo de empleados'),
      (6, '70500000', 0,        37.50,    'Cheerfy · tecleado a mano en la caja'),
      (7, '70500002', 0,        1190.54,  'Glovo · tecleado a mano en la caja'),
      (8, '70500003', 0,        1040.89,  'Uber · tecleado a mano en la caja'),
      (9, '70500004', 0,        107.40,   'Just Eat · tecleado a mano en la caja'),
      (10, '47700010', 0,       3463.06,  'IVA repercutido 10 %')) x(o, c, d, h, t);
  v_entry := (public._journal_entry_proponer(v_e,
    jsonb_build_object('fecha', date '2026-10-01', 'series', 1, 'concepto', 'Ventas de enero a junio de 2026 sin registrar, según Revo', 'source_type', 'manual', 'confianza', 'seguro',
      'documento', v_doc,
      'porque', 'La caja de Revo suma 491.345,79 de ventas de enero a junio (sin 223,76 de invitaciones) y en los libros había 453.252,09. La tarjeta es un neto: 39.575,20 de mayo y junio sin apuntar menos 27.817,15 apuntados de más de enero a abril. Entra el 01/10/2026 porque el 1T y el 2T están presentados.',
      'razones', jsonb_build_array(jsonb_build_object('decision', 'Encargo de Julio del 23/12', 'porque', 'Lo que afecta a impuesto, con fecha del 4T. Comprobado que no estaba ni en Cegid ni en Sumied.'))),
    v_lineas, null, v_quien, null) ->> 'id')::uuid;
  if v_entry is null then raise exception 'Frango · ventas 1S: el asiento no ha salido.'; end if;
  perform public._journal_entry_validar(v_entry, v_quien);
  update public.vat_book_entry set invoice_type = 'F2', counterpart_name = 'VENTAS A CONSUMIDOR FINAL', updated_at = now(), updated_by_name = v_quien where entry_id = v_entry;

  -- LO QUE HA SALIDO ------------------------------------------------------------------------------------------------------
  select string_agg(code || ' ' || saldo, ' · ' order by code) into v_txt from (
    select a.code, sum(l.debit - l.credit)::numeric(14,2) saldo from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = v_entry group by a.code) x;
  if v_txt is distinct from '43000000 38093.70 · 47700010 -3463.06 · 70500000 -32291.81 · 70500002 -1190.54 · 70500003 -1040.89 · 70500004 -107.40' then
    raise exception 'Frango · ventas 1S: sale en otras cuentas: %', v_txt;
  end if;
  select count(*), min(v.book || ' ' || v.invoice_type || ' ' || v.number || ' ' || v.issue_date || ' ' || coalesce(v.operation_date::text, '-') || ' ' || v.tax_base || ' ' || v.tax_amount || ' ' || v.total)
    into v_n, v_txt from public.vat_book_entry v where v.entry_id = v_entry and v.voided_at is null;
  if v_n <> 1 or v_txt is distinct from 'issued F2 REVO-1S-2026 2026-10-01 - 34630.64 3463.06 38093.70' then
    raise exception 'Frango · ventas 1S: en el libro de IVA sale otra cosa: % · %', v_n, v_txt;
  end if;
  -- Sale a ERP10 como factura emitida, sin nada que la pare.
  select p into v_p from jsonb_array_elements(public.conta_erp10_por_salir(v_e, date '2026-10-01') -> 'partidas') p where p ->> 'entry_id' = v_entry::text;
  if v_p ->> 'clase' is distinct from 'emitida' or not coalesce((v_p ->> 'sale')::boolean, false) then raise exception 'Frango · ventas 1S: no saldría a ERP10: %', v_p; end if;
  raise notice 'Frango · ventas 1S: un asiento, 34.630,64 + 3.463,06 = 38.093,70.';
end $$;
