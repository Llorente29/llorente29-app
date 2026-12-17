-- supabase/migrations/20261217T2130_ko45m7_abonos_restan.sql
-- cambia: public.conta_impuesto_303_apuntes(uuid,integer,text), public.conta_banco_est_procesar(uuid,jsonb,jsonb,text) · prueba: supabase/staging/sql/20261217_ko45m7_abonos_restan_prueba.sql
--
-- ABO1 · En los libros de un autónomo (estimación), un abono de compra RESTA, lo guarde Sumied como lo guarde.
-- Hay dos formas de guardar un abono recibido (doc_kind credit_note) y las dos son de verdad:
--   · traído de ERP10 (conta_estimacion_traer_erp10): los importes en POSITIVO (34 de Anny el 17/12, todos guardados);
--   · leído del PDF (Documentos, correo, Drive): los importes ya en NEGATIVO (como en sociedades).
-- El 303 de estimación (IVA1) y el cuadre de un cargo del banco con varias recibidas les daban la vuelta SIEMPRE: el leído del
-- PDF acababa SUMANDO. Caso real: el abono de GoCardless de Anny (−17,51; IVA autoliquidado −3,68), aún sin guardar.
-- Ahora: abono → −|importe|, venga como venga. Una factura (invoice), con su signo, como antes.
-- Medido el 17/12 en producción: ningún abono en negativo está guardado en los libros de ninguna empresa (el único en
-- estimación es el de GoCardless, sin guardar). No hay nada mal guardado que corregir: NO TOCA FILAS.
--
-- CAMBIA en caliente, misma firma, por sustitución de texto medido (cuerpos de partida = producción 17/12: md5 de
-- pg_get_functiondef ebefa804… y a4fe8f41…), con respaldo. Se puede pasar dos veces (si ya está cambiada, nada).
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261217T2130_ko45m7_abonos_restan.down.sql

create or replace function pg_temp.abo1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if strpos(v_def, 'ABO1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'ABO1: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261217T2130_ko45m7_abonos_restan');
  execute v_def;
end $$;

-- 1 · El 303 de estimación: las recibidas guardadas en los libros.
select pg_temp.abo1_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  array['(select case when si.doc_kind = ''credit_note'' then -1 else 1 end as signo) s',
        '(select si.doc_kind = ''credit_note'' as abono) s  -- ABO1: un abono resta, en positivo (ERP10) o en negativo (PDF)', '1'],
  array['s.signo * coalesce(si.tax_base_total, 0)',
        'case when s.abono then -abs(coalesce(si.tax_base_total, 0)) else coalesce(si.tax_base_total, 0) end', '1'],
  array['s.signo * si.tax_total',
        'case when s.abono then -abs(si.tax_total) else si.tax_total end', '2'],
  array['s.signo * coalesce(si.surcharge_total, 0)',
        'case when s.abono then -abs(coalesce(si.surcharge_total, 0)) else coalesce(si.surcharge_total, 0) end', '1']
]);

-- 2 · El cargo del banco que paga varias recibidas: lo que suman (un abono resta).
select pg_temp.abo1_cambiar('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)', array[
  array['sum(case when doc_kind = ''credit_note'' then -grand_total else grand_total end)',
        'sum(case when doc_kind = ''credit_note'' then -abs(grand_total) else grand_total end) /* ABO1: un abono resta */', '1']
]);

do $$ begin
  if strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'ABO1') = 0
     or strpos(pg_get_functiondef('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)'::regprocedure), 'ABO1') = 0 then
    raise exception 'ABO1: no han quedado cambiadas las dos funciones.';
  end if;
end $$;
