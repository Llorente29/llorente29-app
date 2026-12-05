-- supabase/migrations/20261209T1900_a20s_salida_rapida.sql
--
-- A20s · «Salida a ERP10» de noviembre de QBO (04/12, 08:23): «No se ha podido leer lo que sale: Está tardando más de lo
-- normal». Ya cuadrado el mes, conta_erp10_por_salir tarda 3,1 s por llamada (217 facturas, 206 cuentas nuevas) y la
-- pantalla la pide cinco veces a la vez (lo que sale, recibidas, emitidas, asientos y días del TPV): pasa de los 8 s.
-- Medido en solo lectura (copias temporales de la función): el tiempo es el CTE «malas», que Postgres mete dentro del
-- cruce y recalcula. Con «malas as materialized» se calcula una vez: 0,2 s, y el resultado es el mismo (misma huella md5).
-- Esta tanda solo cambia eso. Misma firma. Su respaldo, antes. No escribe en ninguna fila. Nada en el camino del pedido.
--
-- cambia: public.conta_erp10_por_salir(uuid,date) · prueba: supabase/staging/sql/20261209_a20s_salida_rapida_prueba.sql
--
-- Vuelta atrás: supabase/vuelta-atras/20261209T1900_a20s_salida_rapida.down.sql

select public._respaldar_funcion('public.conta_erp10_por_salir(uuid,date)', '20261209T1900_a20s_salida_rapida');

do $$
declare
  v_def text := pg_get_functiondef('public.conta_erp10_por_salir(uuid,date)'::regprocedure);
  v_viejo constant text := '  malas as (';
  v_nuevo constant text := '  malas as materialized (';
  v_n int;
begin
  if strpos(v_def, v_nuevo) > 0 then return; end if;   -- ya pasada
  v_n := (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo);
  if v_n <> 1 then raise exception 'A20s: conta_erp10_por_salir no es la medida (% veces «malas», y era 1): no se toca.', v_n; end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $$;
