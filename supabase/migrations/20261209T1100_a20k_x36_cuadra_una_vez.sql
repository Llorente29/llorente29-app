-- supabase/migrations/20261209T1100_a20k_x36_cuadra_una_vez.sql
--
-- A20k · «Salida a ERP10» de QBO no se puede leer (04/12, 06:41): «No se ha podido leer lo que sale: está tardando más de lo
-- normal». Medido en producción (solo lectura): conta_erp10_por_salir llama a _conta_erp10_factura_frenada por cada asiento
-- del mes, y esta, para cada factura de Sumied de noviembre (217 desde la emisión del 03/12), vuelve a calcular
-- _conta_x36_cuadra, que lee la relación de cobros y facturas entera (0,65 s cada vez). Unas 220 veces: más de 2 minutos, y la
-- pantalla corta a los pocos segundos.
-- Esta tanda: _conta_x36_cuadra calcula el cuadre de una empresa y un mes UNA vez por transacción y lo guarda en una
-- variable de la transacción (set_config local); las siguientes llamadas de la misma transacción leen lo guardado. Cada
-- lectura de la pantalla es una transacción: siempre ve el cuadre de ese momento. La respuesta es la misma que antes.
-- Misma firma. Su respaldo, antes. No escribe en ninguna fila. Nada en el camino del pedido.
--
-- cambia: public._conta_x36_cuadra(uuid,date) · prueba: supabase/staging/sql/20261209_a20k_x36_cuadra_una_vez_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261209T1100_a20k_x36_cuadra_una_vez.down.sql

select public._respaldar_funcion('public._conta_x36_cuadra(uuid,date)', '20261209T1100_a20k_x36_cuadra_una_vez');

create or replace function public._conta_x36_cuadra(p_company uuid, p_mes date)
returns boolean
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  -- A20k · El cuadre de esta empresa y este mes, una vez por transacción.
  v_k text := 'conta_x36.cuadra_' || replace(p_company::text, '-', '') || '_' || to_char(p_mes, 'YYYYMM');
  v_c text := current_setting(v_k, true);
  v_r jsonb; v_s jsonb; v_ok boolean;
begin
  if v_c in ('t', 'f') then return v_c = 't'; end if;
  begin
    v_r := public._conta_x36_relacion_resumen(public._conta_x36_relacion(p_company, p_mes));
    if v_r is null then
      v_ok := false;
    else
      v_s := public._conta_x36_lo_del_mes(p_company, p_mes);
      v_ok := (v_s->>'pendientes')::int = 0
         and jsonb_array_length(v_s->'sin_pdf') = 0
         and (v_r->>'cuadra')::boolean and (v_r->>'pendiente_cent')::bigint = 0 and (v_r->>'por_emitir')::int = 0
         and (v_r->'por_serie') = (v_s->'por_serie')
         and (v_r->>'cobrado_cent')::bigint = (v_s->>'cobros_cent')::bigint;
    end if;
  exception when others then
    v_ok := false;   -- una relación que no se puede leer no cuadra: no se sube nada
  end;
  v_ok := coalesce(v_ok, false);
  perform set_config(v_k, case when v_ok then 't' else 'f' end, true);
  return v_ok;
end $function$;
