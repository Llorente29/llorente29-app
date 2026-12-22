-- supabase/migrations/20261222T0910_fyi2mg_lote_volver_a_pasar.sql
-- cambia: public.conta_alta_bloque_item · prueba: supabase/staging/sql/20261222_fyi2mg_lote_volver_a_pasar_prueba.sql
-- cambia: public.conta_alta_bloque · prueba: supabase/staging/sql/20261222_fyi2mg_lote_volver_a_pasar_prueba.sql
--
-- LOTE22 · LOS QUE FALLARON LA NOCHE DEL 22/12, OTRA VEZ A LA COLA (Julio, 22/12: arreglar los fallidos del lote). Con lo de la 0900 puesto:
--   a · del lote 1d35c380 (acabado), 713, 735, 847 y 17: su alta se quedó a medias en las recibidas. Vuelven a «pendiente» con lo hecho; la
--       noche trae solo lo que falta (volver a traer no duplica: va por la clave de ERP10).
--   b · del mismo lote, 196 (sus emitidas) y 392, 388 y 530 (sus recibidas): no cuadraron porque ERP10 tiene documentos o retenciones que no
--       entraron. Vuelven a traer ese paso y a cuadrar. 160 y 680 no traen nada: su diferencia era del cuadre; solo se les vuelve a mirar.
--   c · del lote b28aa1d5 (en marcha), 1018, 1076, 1180, 1227 y 1265: ERP10 los rechazó un momento (hoy los cinco abren bien).
-- Solo puede haber un lote abierto por despacho: los de a y b pasan al abierto (si ninguno lo está, se reabre el viejo y van todos a él), y el número de ítems de cada lote se ajusta para que
-- siga siendo lo que hay en él. Ninguna empresa pasa a salida real, no se toca ninguna factura ni nada en ERP10, y nada va a clientes.
-- Cada fila, solo si sigue como la dejó la noche. Se puede pasar dos veces. En una base sin esos lotes, nada.
-- Vuelta atrás: supabase/vuelta-atras/20261222T0910_fyi2mg_lote_volver_a_pasar.down.sql

do $$
declare
  v_viejo public.conta_alta_bloque; v_abierto public.conta_alta_bloque;
  v_a int; v_b int; v_c int; v_m int;
  -- El próximo cuadre de noche (03:00 de Madrid), como lo apunta el alta (ALT7a).
  v_noche constant date := (now() at time zone 'Europe/Madrid')::date + case when (now() at time zone 'Europe/Madrid')::time < time '03:00' then 0 else 1 end;
begin
  select * into v_viejo from public.conta_alta_bloque where id = '1d35c380-232b-4cb1-9a5a-f575b3d93ee6' for update;
  if v_viejo.id is null then raise notice 'LOTE22: esta base no tiene esos lotes; no se cambia nada.'; return; end if;
  select * into v_abierto from public.conta_alta_bloque where account_id = v_viejo.account_id and estado in ('esperando', 'en_marcha', 'frenado') for update;
  if v_abierto.id is null then
    update public.conta_alta_bloque set estado = 'esperando', acabado_en = null where id = v_viejo.id;
    v_abierto := v_viejo;
  end if;

  -- a · a medias en las recibidas
  update public.conta_alta_bloque_item set lote_id = v_abierto.id, estado = 'pendiente', causa = null, causa_texto = null, intentos = 0, siguiente_intento = null,
         reservado_desde = null, cuenta_freno = true, actualizado_en = now()
   where lote_id = v_viejo.id and codigo in ('713', '735', '847', '17') and estado = 'fallo' and causa = 'traer_recibidas_23505' and company_id is not null;
  get diagnostics v_a = row_count;

  -- b · traídas, pero sin cuadrar: el paso que les falta (y el cuadre de esa noche, otra vez)
  update public.conta_alta_bloque_item set lote_id = v_abierto.id, estado = 'pendiente', causa = null, causa_texto = null, intentos = 0, siguiente_intento = null,
         reservado_desde = null, cuenta_freno = true, cuadre_id = null, cuadre_estado = null, cuadre_diferencias = null,
         pasos = jsonb_set(pasos, case when codigo = '196' then '{ingresos,ok}'::text[] else '{recibidas,ok}'::text[] end, 'false'::jsonb), actualizado_en = now()
   where lote_id = v_viejo.id and codigo in ('196', '392', '388', '530') and estado = 'en_prueba' and cuadre_estado = 'no_cuadra' and company_id is not null;
  get diagnostics v_b = row_count;
  update public.conta_alta_bloque_item set causa = null, causa_texto = null, cuadre_id = null, cuadre_estado = null, cuadre_diferencias = null,
         noche_cuadre = v_noche, actualizado_en = now()
   where lote_id = v_viejo.id and codigo in ('160', '680') and estado = 'en_prueba' and cuadre_estado = 'no_cuadra' and noche_cuadre = date '2026-12-22';

  -- c · los que ERP10 rechazó un momento
  update public.conta_alta_bloque_item set lote_id = v_abierto.id, estado = 'pendiente', causa = null, causa_texto = null, intentos = 0, siguiente_intento = null, reservado_desde = null,
         cuenta_freno = true, actualizado_en = now()
   where lote_id = 'b28aa1d5-ad1f-482f-a160-96851b2ea410' and account_id = v_viejo.account_id and codigo in ('1018', '1076', '1180', '1227', '1265') and estado = 'fallo'
     and causa in ('erp10_claves', 'erp10_no_existe') and company_id is null;
  get diagnostics v_c = row_count;

  -- El número de ítems de cada lote, el que tiene.
  update public.conta_alta_bloque b set n_items = x.n
    from (select lote_id, count(*)::int n from public.conta_alta_bloque_item where lote_id in (v_viejo.id, v_abierto.id, 'b28aa1d5-ad1f-482f-a160-96851b2ea410') group by lote_id) x
   where b.id = x.lote_id and b.n_items <> x.n;
  get diagnostics v_m = row_count;
  raise notice 'LOTE22: vuelven a la cola % a medias, % sin cuadrar y % rechazados por ERP10 (lotes con el número ajustado: %).', v_a, v_b, v_c, v_m;
end $$;
