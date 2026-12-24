-- supabase/migrations/20261224T0830_3870ds_frango_terceros_bien_puestos.sql
--
-- FRANGO 2026 · SIETE PAGOS DEL BANCO, AL TERCERO QUE ES. Solo la empresa bd73d3ae-… (1557 en ERP10). Sin nombres de personas (T11).
-- Julio, 24/12 0:52: conciliar el banco es casar cada movimiento con su asiento, su proveedor o cliente y su documento. Al mirarlos uno a uno (registro
-- «conciliacion_con_documentos.xlsx» del proyecto), siete pagos que apuntó la otra gestoría estaban contra un tercero que no es el del recibo.
--
-- Qué hace: cinco asientos nuevos, sin IVA; no se borra ni se cambia nada.
--   11/03    174,00  de Vodafone a TheFork             el recibo lo gira TheFork
--   12/06    515,96  de Eleia a Visalia                el recibo es de Visalia
--   17/07  1.030,00  de las nóminas a la arrendadora   es una transferencia a ella
--   21/09    262,36  entre las dos fichas de la asesoría  la factura 2026/2408 está en la otra
--   01/10      9,95  de dos proveedores a comisiones   tres comisiones de tarjeta (2,20 + 5,55 + 2,20) de febrero a julio: es gasto, va al 4T
-- Los cuatro primeros, en la fecha del pago (Julio, 23/12 16:22: lo que no afecta a impuesto, en su fecha real). Salen solos a ERP10.
--
-- PARA, sin tocar nada, si algún pago no es el medido el 24/12.
--
-- autorizo: 20261224T0830_3870ds_frango_terceros_bien_puestos.sql (Julio, 23/12 16:22 y 24/12 0:52; 19/12 17:58: los hilos aplican solos).
-- destruye: nada. Cinco asientos nuevos, con su respaldo (conta_respaldo_3870ds_terceros). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace con otro asiento.

create table if not exists public.conta_respaldo_3870ds_terceros (
  id        bigint generated always as identity primary key,
  fecha     date not null,
  de        text not null,
  a         text not null,
  importe   numeric(14,2) not null,
  originales uuid[] not null,
  entry_id  uuid not null,
  creado_en timestamptz not null default now()
);
comment on table public.conta_respaldo_3870ds_terceros is
  'Frango 2026: los pagos del banco pasados al tercero que es (24/12): de qué cuenta a cuál, los asientos originales y el nuevo. Solo la lee el servidor.';
alter table public.conta_respaldo_3870ds_terceros enable row level security;
revoke all on public.conta_respaldo_3870ds_terceros from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e      constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_quien  constant text := 'Claude (encargo de Julio, 24/12)';
  v_c public.company; r record; v_entry uuid; v_n int; v_lineas jsonb;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'Frango · terceros: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_3870ds_terceros) then raise exception 'Frango · terceros: ya están cambiados. No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- Los siete pagos, como se midieron: validados, en su día, con esa cuenta en el debe y el banco en el haber.
  create temp table _fr_ter (original uuid, dia date, de text, a text, importe numeric(14,2), fecha date, concepto text) on commit drop;
  insert into _fr_ter values
    ('489507f7-ee91-4c75-aded-8ac91cd6ab85', '2026-03-11', '40000120', '40000159',  174.00, '2026-03-11', 'El recibo del 11/03 es de TheFork, no de Vodafone'),
    ('7e436ab7-7688-4bb1-aeb4-95e095cd5fe9', '2026-06-12', '40000185', '41000035',  515.96, '2026-06-12', 'El recibo del 12/06 es de Visalia, no de Eleia'),
    ('22a89a68-bb26-4647-8800-516de9bb2af2', '2026-07-17', '46500000', '41000018', 1030.00, '2026-07-17', 'El pago del 17/07 es a la arrendadora, no una nómina'),
    ('5f16fbf9-429a-4ecd-95a9-bc47f1dac0e1', '2026-09-21', '40000055', '41000001',  262.36, '2026-09-21', 'Pago fra. 2026/2408, a la ficha donde está la factura'),
    ('4b29ee0f-9d2c-48a7-8f15-30d97e486722', '2026-02-08', '40000193', '62600000',    2.20, '2026-10-01', 'Comisiones de tarjeta de febrero, mayo y julio'),
    ('1c367e51-7ce5-4744-ac20-9d61ecb3f8b7', '2026-05-29', '41000015', '62600000',    5.55, '2026-10-01', 'Comisiones de tarjeta de febrero, mayo y julio'),
    ('ef6dff93-1b27-4ddc-9d22-769610fd2d68', '2026-07-23', '40000193', '62600000',    2.20, '2026-10-01', 'Comisiones de tarjeta de febrero, mayo y julio');
  select count(*) into v_n
    from _fr_ter t join public.journal_entry e on e.id = t.original and e.company_id = v_e and e.status = 'validado' and e.entry_date = t.dia
   where exists (select 1 from public.journal_line l join public.company_account c on c.id = l.company_account_id where l.entry_id = e.id and c.code = t.de and l.debit = t.importe)
     and exists (select 1 from public.journal_line l join public.company_account c on c.id = l.company_account_id where l.entry_id = e.id and c.code like '572%' and l.credit = t.importe)
     and (select count(*) from public.journal_line l where l.entry_id = e.id) = 2;
  if v_n <> 7 then raise exception 'Frango · terceros: solo % de los 7 pagos son como se midieron.', v_n; end if;
  -- Y nadie los ha corregido ya: ninguna de esas cuentas tiene un haber de ese importe desde el día del pago.
  select count(*) into v_n
    from _fr_ter t join public.company_account c on c.company_id = v_e and c.code = t.de
    join public.journal_line l on l.company_account_id = c.id and l.credit = t.importe
    join public.journal_entry e on e.id = l.entry_id and e.status <> 'anulado' and e.entry_date >= t.dia
   where t.importe > 100;
  if v_n <> 0 then raise exception 'Frango · terceros: % pagos parecen corregidos ya.', v_n; end if;

  for r in select fecha, a, concepto, sum(importe) as importe, array_agg(original order by dia) as originales, string_agg(distinct de, ' y ') as de from _fr_ter group by 1, 2, 3 order by 1 loop
    select jsonb_build_array(jsonb_build_object('cuenta', r.a, 'debe', r.importe, 'haber', 0, 'comun', true, 'concepto', r.concepto))
           || jsonb_agg(jsonb_build_object('cuenta', x.de, 'debe', 0, 'haber', x.importe, 'comun', true, 'concepto', r.concepto) order by x.de)
      into v_lineas from (select de, sum(importe) as importe from _fr_ter where fecha = r.fecha and a = r.a group by de) x;
    v_entry := (public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 4, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro',
        'porque', 'Encargo de Julio del 24/12: cada movimiento del banco, con su tercero. El texto del banco dice de quién es.', 'razones', '[]'::jsonb),
      v_lineas, '{}'::jsonb, v_quien, null) ->> 'id')::uuid;
    perform public._journal_entry_validar(v_entry, v_quien);
    insert into public.conta_respaldo_3870ds_terceros (fecha, de, a, importe, originales, entry_id) values (r.fecha, r.de, r.a, r.importe, r.originales, v_entry);
  end loop;

  select count(*) into v_n from public.conta_respaldo_3870ds_terceros b join public.journal_entry e on e.id = b.entry_id and e.status = 'validado' and e.company_id = v_e and e.entry_date = b.fecha;
  if v_n <> 5 or (select sum(importe) from public.conta_respaldo_3870ds_terceros) <> 1992.27 then raise exception 'Frango · terceros: salen % asientos validados y no 5.', v_n; end if;
  raise notice 'Frango · terceros: 5 asientos, 1.992,27.';
end $$;
