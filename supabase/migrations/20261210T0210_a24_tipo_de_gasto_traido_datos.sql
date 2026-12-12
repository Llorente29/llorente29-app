-- supabase/migrations/20261210T0210_a24_tipo_de_gasto_traido_datos.sql
--
-- A24 · DATOS. Las empresas cuya carga de otro programa ya está dada por buena (hoy, solo QBO INTEGRITY: sus 7 cargas de
-- ERP10) reciben ahora lo que la 0200 hace sola al dar por buena una carga: la «Subcuenta de gasto» y el tipo de gasto de
-- cada proveedor, sacados de sus facturas traídas, sin pisar nada de lo que ya tenga.
--
-- Medido en producción el 04/12 a las 21:20 UTC (solo lectura, QBO, cuenta f4e8032d…, empresa 58e574ec…):
--   · 173 proveedores con facturas traídas; 143 con asiento a alguna subcuenta 6…: 113 a una sola, 30 a varias
--     (la que más; el reparto queda en conta_gasto_traido y en el historial del plan);
--   · ninguna «Subcuenta de gasto» (papel «gasto») ni ningún tipo de gasto en las 245 fichas de la cuenta;
--   · tipo de gasto por las tres primeras cifras: 141 (621 alquiler 1, 622 reparaciones 3, 623 profesionales 12,
--     624 transportes 1, 625 seguros 1, 628 suministros 5, 629 otros servicios 118); los 2 de la 649 sin tipo (no hay uno).
--   · de las 13 recibidas en revisión subidas el 04/12 (9 proveedores), 12 quedan con su subcuenta; la de BRASARGENTOS no
--     (no tiene ni una factura traída: sigue preguntando).
-- Es la misma sentencia que _conta_gasto_traido_poner (0200), escrita aquí para que se vea lo que escribe: inserta en
-- company_account_link, company_account_log, conta_gasto_traido y conta_gasto_traido_vez, y cambia
-- supplier.expense_category_id solo donde está vacío. Por eso pide «autorizo».
-- Para si sale más de lo medido (más de 160 subcuentas en una empresa). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261210T0210_a24_tipo_de_gasto_traido_datos.down.sql

do $$
declare
  v_c record; v_acc uuid; v_prog text; v_quien constant text := 'A24 · de lo traído'; v_enl int; v_tip int; v_mez int;
begin
  for v_c in select r.company_id, (array_agg(r.id order by r.started_at desc nulls last))[1] as carga,
                    (array_agg(r.program order by r.started_at desc nulls last))[1] as program
               from public.import_run r where r.kind = 'carga' and r.status = 'dada_por_buena' group by r.company_id loop
    select account_id into v_acc from public.company where id = v_c.company_id;
    v_prog := case v_c.program when 'erp10' then 'ERP10' when 'diez' then 'Diez' else 'el programa de antes' end;

    with d as materialized (
      select x.*, s.name as proveedor
        from public._conta_gasto_traido_de(v_c.company_id) x
        join public.supplier s on s.id = x.supplier_id and s.account_id = v_acc
       where not exists (select 1 from public.company_account_link k where k.company_id = v_c.company_id and k.entity = 'supplier'
                                                                       and k.entity_id = x.supplier_id::text and k.role = 'gasto')
         and not exists (select 1 from public.conta_gasto_traido g where g.company_id = v_c.company_id and g.supplier_id = x.supplier_id)
    ),
    p as materialized (
      select d.*, case when d.cuentas = 1 and d.facturas = 1 then format('Su factura traída de %s fue a %s · %s.', v_prog, d.code, d.nombre)
                       when d.cuentas = 1 then format('Sus %s facturas traídas de %s fueron a %s · %s.', d.facturas, v_prog, d.code, d.nombre)
                       else format('Sus %s facturas traídas de %s fueron a %s cuentas; la que más, %s · %s (%s). Las demás: %s.',
                                   d.facturas, v_prog, d.cuentas, d.code, d.nombre, (d.reparto->0->>'facturas'),
                                   (select string_agg(format('%s (%s)', e->>'cuenta', e->>'facturas'), ', ' order by o)
                                      from jsonb_array_elements(d.reparto) with ordinality as z(e, o) where o > 1)) end as porque
        from d
    ),
    l as (
      insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
      select v_acc, v_c.company_id, p.company_account_id, 'supplier', p.supplier_id::text, 'gasto', 'migrated' from p
      returning id, entity_id
    ),
    s as (
      update public.supplier su set expense_category_id = p.expense_category_id
        from p where su.id = p.supplier_id and su.account_id = v_acc and su.expense_category_id is null and p.expense_category_id is not null
      returning su.id, su.expense_category_id
    ),
    h as (
      insert into public.company_account_log (account_id, company_id, que, code, detalle, antes, despues, source, done_by_name)
      select v_acc, v_c.company_id, 'enlace_cambiado', p.code, format('Subcuenta de gasto de %s → %s. %s', p.proveedor, p.code, p.porque),
             jsonb_build_object('code', null),
             jsonb_build_object('code', p.code, 'entity', 'supplier', 'entity_id', p.supplier_id, 'role', 'gasto', 'de', 'a24_lo_traido',
                                'reparto', case when p.cuentas > 1 then p.reparto end),
             'migrated', v_quien
        from p
      returning 1
    ),
    g as (
      insert into public.conta_gasto_traido (company_id, supplier_id, account_id, link_id, company_account_id, code, expense_category_id,
                                             facturas, cuentas, reparto, carga, porque, quien)
      select v_c.company_id, p.supplier_id, v_acc, l.id, p.company_account_id, p.code, s.expense_category_id,
             p.facturas, p.cuentas, p.reparto, v_c.carga, p.porque, v_quien
        from p join l on l.entity_id = p.supplier_id::text left join s on s.id = p.supplier_id
      returning cuentas, expense_category_id
    )
    select count(*), count(*) filter (where expense_category_id is not null), count(*) filter (where cuentas > 1)
      into v_enl, v_tip, v_mez
      from g;

    if v_enl > 160 then
      raise exception 'A24 · 0210: en la empresa % salen % subcuentas de gasto y se midieron como mucho 143.', v_c.company_id, v_enl;
    end if;
    insert into public.conta_gasto_traido_vez (company_id, carga, enlaces, tipos, mezcladas, quien)
    values (v_c.company_id, v_c.carga, v_enl, v_tip, v_mez, v_quien);
    raise notice 'A24 · 0210: empresa %: % subcuentas de gasto, % tipos de gasto, % mezcladas.', v_c.company_id, v_enl, v_tip, v_mez;
  end loop;
end $$;
