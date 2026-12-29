-- supabase/migrations/20261228T2345_d5szpu_alt9_modulos_en_bloque.sql
-- cambia: public.conta_alta_bloque_crear · prueba: supabase/staging/sql/20261228_d5szpu_alt9_modulos_en_bloque_prueba.sql
-- cambia: public.conta_semaforo_guardar_lectura · prueba: supabase/staging/sql/20261228_d5szpu_alt9_modulos_en_bloque_prueba.sql
-- cambia: public.conta_alta_bloque_item · prueba: supabase/staging/sql/20261228_d5szpu_alt9_modulos_en_bloque_prueba.sql
--
-- Julio, 28/12: todo autónomo con movimiento en 2026 tiene que estar en Sumied. Al alta en bloque le faltaban dos clases:
--   1 · Los de módulos (TipoContabilidad 2): el alta por código ya los admite desde MODT1; el lote los dejaba fuera. Solo en «modulos».
--   2 · Los de directa normal (TipoContabilidad 3): el semáforo los apartaba como «no es autónomo». Solo en «normal».
-- El resto, como estaba: la directa simplificada (1) elige entre simplificada y normal, y ninguna otra clase entra.
-- No escribe ninguna fila. Vuelta atrás: supabase/vuelta-atras/20261228T2345_d5szpu_alt9_modulos_en_bloque.down.sql
alter table public.conta_alta_bloque_item drop constraint if exists conta_alta_bloque_item_regimen_check;
alter table public.conta_alta_bloque_item add constraint conta_alta_bloque_item_regimen_check check (regimen in ('simplificada', 'normal', 'modulos'));

do $$
declare
  v_nombre constant text := '20261228T2345_d5szpu_alt9_modulos_en_bloque';
  v_crear constant text := 'public.conta_alta_bloque_crear(uuid,jsonb,text)';
  v_guardar constant text := 'public.conta_semaforo_guardar_lectura(uuid,text,jsonb,text)';
  v_def text; c text[];
begin
  v_def := pg_get_functiondef(to_regprocedure(v_crear));
  if strpos(v_def, 'ALT9') = 0 then
    perform public._respaldar_funcion(v_crear, v_nombre);
    foreach c slice 1 in array array[
      ['v_reg not in (''simplificada'', ''normal'')', 'v_reg not in (''simplificada'', ''normal'', ''modulos'')'],
      ['elsif v_s.tipo_contabilidad is distinct from 1 then v_malos := v_malos || (v_cod || '' (módulos o sin tipo)'');',
       '-- ALT9 · La clase la dice ERP10: 1 directa simplificada, 2 módulos, 3 directa normal.
    elsif coalesce(v_s.tipo_contabilidad, 0) not in (1, 2, 3) then v_malos := v_malos || (v_cod || '' (sin tipo de contabilidad)'');
    elsif v_s.tipo_contabilidad = 2 and v_reg <> ''modulos'' then v_malos := v_malos || (v_cod || '' (está en módulos)'');
    elsif v_s.tipo_contabilidad = 3 and v_reg <> ''normal'' then v_malos := v_malos || (v_cod || '' (está en directa normal)'');
    elsif v_s.tipo_contabilidad = 1 and v_reg = ''modulos'' then v_malos := v_malos || (v_cod || '' (no está en módulos)'');']
    ] loop
      if (length(v_def) - length(replace(v_def, c[1], ''))) / length(c[1]) <> 1 then raise exception 'conta_alta_bloque_crear no es la que se esperaba (%).', left(c[1], 40); end if;
      v_def := replace(v_def, c[1], c[2]);
    end loop;
    execute v_def;
  end if;

  v_def := pg_get_functiondef(to_regprocedure(v_guardar));
  if strpos(v_def, 'v_tipo in (1, 2, 3)') = 0 then
    perform public._respaldar_funcion(v_guardar, v_nombre);
    if (length(v_def) - length(replace(v_def, 'v_tipo in (1, 2)', ''))) / length('v_tipo in (1, 2)') <> 3 then raise exception 'conta_semaforo_guardar_lectura no es la que se esperaba.'; end if;
    execute replace(v_def, 'v_tipo in (1, 2)', 'v_tipo in (1, 2, 3)');
  end if;
end $$;
