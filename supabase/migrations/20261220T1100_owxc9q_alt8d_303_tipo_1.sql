-- supabase/migrations/20261220T1100_owxc9q_alt8d_303_tipo_1.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261220_owxc9q_alt8d_303_tipo_1_prueba.sql
--
-- ALT8d · EN UNA RECIBIDA TRAÍDA DE ERP10, SU TipoFactura DECIDE EL 303, COMO EN ERP10 (REGLA 1). Sumied decidía si una recibida es
-- autoliquidada por sus totales (el total es la base) y, si lo es, intracomunitaria o inversión del sujeto pasivo por el TipoFactura
-- 5/7 o el país. ERP10 lo decide por su TipoFactura (medido el 20/12 con los 303 de Julio):
--   · 3 o 5 → intracomunitaria ([10]/[11] y [36]/[37]) AUNQUE el proveedor cobre el I.V.A.: 303 4T 2025 del 22, casilla [10] = 1.733,35
--     con su recibida 230 (proveedor de Francia, 75,70 + 15,90 de I.V.A., tipo 3); Sumied la llevaba a [28]/[29] (1.657,65);
--   · 7 → inversión del sujeto pasivo ([12]/[13] y [28]/[29]);
--   · 1 → operación interior, solo [28]/[29], AUNQUE el total sea la base (la recibida 6 de 2026 del 462: Sumied la autoliquidaba).
-- Sin TipoFactura guardado, o con otro (0 en los ejercicios viejos de ERP10), por sus totales y el país, como siempre.
--
-- Cambia en caliente una función (misma firma, por sustitución de texto medido, con respaldo). Sin tablas ni filas. Nada en el camino
-- del pedido. Se puede pasar dos veces (si ya lleva «ALT8d», no se toca).
-- Vuelta atrás: supabase/vuelta-atras/20261220T1100_owxc9q_alt8d_303_tipo_1.down.sql

create or replace function pg_temp.alt8d_cambiar(p_firma text, p_cambios text[][])
returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if strpos(v_def, 'ALT8d') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'ALT8d: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261220T1100_owxc9q_alt8d_303_tipo_1');
  execute v_def;
end $$;

select pg_temp.alt8d_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  -- a · el TipoFactura guardado de esta recibida
  array['    cross join lateral (select coalesce(si.tax_total, 0) <> 0',
        '    -- ALT8d · El TipoFactura que ERP10 guardó para esta recibida (traída) decide, como en ERP10: 1 normal, 3 o 5 intracomunitaria, 7 ISP.' || chr(10) ||
        '    cross join lateral (select (select k.tipo_factura from public.conta_estimacion_erp10 x' || chr(10) ||
        '                                  join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio' || chr(10) ||
        '                                                                           and k.actividad = x.actividad and k.numero = x.numero' || chr(10) ||
        '                                 where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = ''recibida''' || chr(10) ||
        '                                   and x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1) as tipo_propio) tp' || chr(10) ||
        '    cross join lateral (select coalesce(si.tax_total, 0) <> 0 and coalesce(tp.tipo_propio, -1) <> 1', '1'],
  -- b · autoliquidada: con 3, 5 o 7 guardado, sí (aunque el proveedor cobre el I.V.A.); si no, por los totales
  array['and abs(coalesce(si.grand_total, 0) - (coalesce(si.tax_base_total, 0) - coalesce(si.withholding_amount, 0))) < 0.02 as autoliquidada',
        'and (coalesce(tp.tipo_propio, -1) in (3, 5, 7)' || chr(10) ||
        '                                    or abs(coalesce(si.grand_total, 0) - (coalesce(si.tax_base_total, 0) - coalesce(si.withholding_amount, 0))) < 0.02) as autoliquidada', '1'],
  -- c · intracomunitaria: con 3 o 5 guardado, sí; con 7, no; si no, como siempre (CUA1)
  array['coalesce(case (select k.tipo_factura',
        'coalesce(case when tp.tipo_propio in (3, 5) then true when tp.tipo_propio = 7 then false end, case (select k.tipo_factura', '1']
]);

do $$ begin
  if strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'ALT8d') = 0 then
    raise exception 'ALT8d: conta_impuesto_303_apuntes no ha quedado cambiada.';
  end if;
end $$;
