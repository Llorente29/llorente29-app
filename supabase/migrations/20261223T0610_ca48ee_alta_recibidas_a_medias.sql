-- supabase/migrations/20261223T0610_ca48ee_alta_recibidas_a_medias.sql
-- cambia: public.conta_alta_bloque_item · prueba: supabase/staging/sql/20261223_ca48ee_alta_recibidas_a_medias_prueba.sql
-- cambia: public.conta_alta_bloque · prueba: supabase/staging/sql/20261223_ca48ee_alta_recibidas_a_medias_prueba.sql
--
-- Julio, 23/12: 11 autónomos subidos de ERP10 se quedaron a medias, casi todos por tiempo agotado (57014) al traer sus recibidas.
--   1 · La causa: next_supplier_invoice_code busca el último «FAC-n» leyendo TODAS las recibidas de la cuenta, una vez por cada recibida. Cada
--       autónomo que entra en la cuenta del despacho lo hace más lento. Medido en local, un lote de 80: con 40.000 recibidas en la cuenta, 5,2 s;
--       con este índice, 0,2 s. La función no cambia.
--   2 · Los que ya tienen su empresa y les faltan las recibidas vuelven a la cola con lo hecho: solo se trae lo que falta (no duplica, va por la
--       clave de ERP10). Van al lote abierto; si está parado, esperan a que un administrador pulse «Seguir». Lo de antes se guarda en pasos._antes.
-- Vuelta atrás: supabase/vuelta-atras/20261223T0610_ca48ee_alta_recibidas_a_medias.down.sql
create index if not exists supplier_invoice_codigo_numero
  on public.supplier_invoice (account_id, ((regexp_replace(code, '\D', '', 'g'))::integer)) where code ~ '^FAC-\d+$';

do $$
declare v_cuenta uuid; v_lote uuid; v_n int := 0; v_k int;
begin
  for v_cuenta in select distinct account_id from public.conta_alta_bloque_item where estado = 'fallo' and company_id is not null loop
    select id into v_lote from public.conta_alta_bloque where account_id = v_cuenta and estado in ('esperando', 'en_marcha', 'frenado') order by creado_en desc limit 1 for update;
    if v_lote is null then
      -- Ninguno abierto: el último acabado se reabre.
      select id into v_lote from public.conta_alta_bloque where account_id = v_cuenta and estado = 'acabado' order by creado_en desc limit 1 for update;
      continue when v_lote is null;
    end if;
    update public.conta_alta_bloque_item i set lote_id = v_lote, estado = 'pendiente', causa = null, causa_texto = null, intentos = 0, siguiente_intento = null,
           reservado_desde = null, cuenta_freno = true, actualizado_en = now(),
           pasos = i.pasos || jsonb_build_object('_antes', jsonb_build_object('lote', i.lote_id, 'causa', i.causa, 'texto', i.causa_texto, 'intentos', i.intentos))
     where i.account_id = v_cuenta and i.estado = 'fallo' and i.company_id is not null and coalesce(i.pasos #>> '{recibidas,ok}', 'false') <> 'true'
       and i.causa in ('traer_recibidas_57014', 'erp10_tarde', 'erp10_5xx', 'cortada') and not i.pasos ? '_antes'
       and not exists (select 1 from public.conta_alta_bloque_item j where j.id <> i.id and j.account_id = i.account_id and j.codigo = i.codigo
                         and (j.lote_id = v_lote or j.estado in ('pendiente', 'en_curso', 'en_prueba', 'en_salida')));
    get diagnostics v_k = row_count; v_n := v_n + v_k;
    if v_k > 0 then
      update public.conta_alta_bloque set estado = 'esperando', acabado_en = null where id = v_lote and estado = 'acabado';
      update public.conta_alta_bloque b set n_items = greatest(1, (select count(*)::int from public.conta_alta_bloque_item i where i.lote_id = b.id))
       where b.account_id = v_cuenta and b.n_items <> greatest(1, (select count(*)::int from public.conta_alta_bloque_item i where i.lote_id = b.id));
    end if;
  end loop;
  raise notice 'Alta en bloque: vuelven a la cola % autónomos a medias.', v_n;
end $$;
