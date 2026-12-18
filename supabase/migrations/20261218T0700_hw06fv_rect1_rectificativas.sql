-- supabase/migrations/20261218T0700_hw06fv_rect1_rectificativas.sql
-- cambia: public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text), public.conta_impuesto_303_cajas(public.vat_book_entry) · prueba: supabase/staging/sql/20261218_rect1_rectificativas_prueba.sql
--
-- RECT1 · Las rectificativas que emite Sumied, de punta a punta (autónomos y sociedades: el mismo motor).
--   1. conta_venta_guardar: al guardar una rectificativa preparada (la de «Corregir · importes», cuyas líneas se cambian antes de
--      emitir) le ponía SIEMPRE la serie «R», y perdía la 2 de QBO que le da conta_venta_corregir (F27). Así salía «R-2026/0001»
--      y no la 2026/2/20 que sigue a la serie 2 de ERP10. Ahora se queda con la suya.
--   2. conta_impuesto_303_cajas: una rectificativa emitida (R1 a R4) no tenía casilla («rectificativa_expedida»: el 303 la dejaba
--      fuera y lo decía). Decidido por Julio el 18/12 («En la 07/09, como ERP10»): resta en la casilla de su tipo, como ERP10 resta
--      las de la serie 2 de la autónoma (1T a 3T de 2026 cuadrados así). La devolución de un día del TPV (R5) sigue en la [14]/[15].
-- Medido el 18/12 en producción: 0 rectificativas emitidas de la R1 a la R4 en el libro de IVA de ninguna empresa, y 0
-- rectificativas en borrador: NO TOCA FILAS y no cambia ningún 303 calculado.
--
-- CAMBIA en caliente, misma firma, por sustitución de texto medido (cuerpos de partida = producción 18/12: md5 de
-- pg_get_functiondef 57a57a15… y 67e876d7…), con respaldo. Se puede pasar dos veces (si ya está cambiada, nada).
-- Nada en el camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261218T0700_hw06fv_rect1_rectificativas.down.sql

create or replace function pg_temp.rect1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if strpos(v_def, 'RECT1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'RECT1: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261218T0700_hw06fv_rect1_rectificativas');
  execute v_def;
end $$;

-- 1 · Guardar una rectificativa no le cambia la serie.
select pg_temp.rect1_cambiar('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)', array[
  array['series_code = case when v_f.doc_type = ''rectificativa'' then ''R'' else',
        'series_code = case when v_f.doc_type = ''rectificativa'' then v_f.series_code /* RECT1: la suya (la 2 de QBO o la R) */ else', '1']
]);

-- 2 · La rectificativa emitida resta en la casilla de su tipo.
select pg_temp.rect1_cambiar('public.conta_impuesto_303_cajas(public.vat_book_entry)', array[
  array['        when v.book = ''issued'' and v.invoice_type like ''R%'' then ''rectificativa_expedida''' || chr(10),
        '        -- RECT1 (Julio, 18/12: «En la 07/09, como ERP10»): una rectificativa emitida (R1 a R4) resta en la casilla de su tipo.' || chr(10), '1']
]);

do $$ begin
  if strpos(pg_get_functiondef('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)'::regprocedure), 'RECT1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_cajas(public.vat_book_entry)'::regprocedure), 'RECT1') = 0 then
    raise exception 'RECT1: no han quedado cambiadas las dos funciones.';
  end if;
  if (select count(*) from pg_proc where proname in ('conta_venta_guardar', 'conta_impuesto_303_cajas')) <> 2 then
    raise exception 'RECT1: hay una sobrecarga de conta_venta_guardar o de conta_impuesto_303_cajas.';
  end if;
end $$;
