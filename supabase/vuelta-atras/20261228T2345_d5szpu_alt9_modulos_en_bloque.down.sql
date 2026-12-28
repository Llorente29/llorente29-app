-- supabase/vuelta-atras/20261228T2345_d5szpu_alt9_modulos_en_bloque.down.sql
-- El alta en bloque, otra vez solo para la directa simplificada. La regla de la modalidad vuelve a la de antes solo si ningún ítem entró como «modulos»:
-- con alguno dentro, la de antes («not valid» incluida) pararía cualquier cambio en él, y con él el lote; entonces se queda admitiéndolos.
select public._restaurar_funcion('public.conta_alta_bloque_crear(uuid,jsonb,text)', '20261228T2345_d5szpu_alt9_modulos_en_bloque');
select public._restaurar_funcion('public.conta_semaforo_guardar_lectura(uuid,text,jsonb,text)', '20261228T2345_d5szpu_alt9_modulos_en_bloque');
do $r$
begin
  if exists (select 1 from public.conta_alta_bloque_item where regimen = 'modulos') then
    raise notice 'alt9 · vuelta atrás: hay ítems de módulos; la regla de la modalidad los sigue admitiendo.';
    return;
  end if;
  alter table public.conta_alta_bloque_item drop constraint if exists conta_alta_bloque_item_regimen_check;
  alter table public.conta_alta_bloque_item add constraint conta_alta_bloque_item_regimen_check check (regimen = any (array['simplificada'::text, 'normal'::text]));
end $r$;
