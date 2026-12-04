-- supabase/migrations/20261210T0000_a21f_comparar_desde_el_inicio.sql
--
-- A21f · «Comprueba que queda igual» (Salida a ERP10, paso 3) comparaba dos periodos distintos:
--   · ERP10, leído por la conexión, desde el día en que la empresa empieza a salir a ERP10 (conta_erp10_salida_empresa.desde);
--   · Sumied (conta_erp10_comprobar), todo el ejercicio.
-- Mientras lo traído de ERP10 estaba en prueba (borrador) no se notaba. QBO, 04/12 20:13: al darlo por bueno (7.349 asientos
-- de enero a octubre), salieron 98 cuentas «con diferencia» (capital social, reservas, inmovilizado…) que no lo son.
-- Lo de antes de ese día ya se comprobó con el sumas y saldos de ERP10 (817 cuentas iguales al céntimo) y no cambia:
-- los saldos de Sumied se suman desde el mismo día que los de ERP10. En una empresa que sale desde el 1 de enero, nada cambia.
-- cambia: conta_erp10_comprobar(uuid,date) · prueba: supabase/staging/sql/20261210_a21f_comparar_desde_el_inicio_prueba.sql

select public._respaldar_funcion('public.conta_erp10_comprobar(uuid,date)', '20261210T0000_a21f_comparar_desde_el_inicio');

do $$
declare
  v_de text := 'and e.status in (''validado'', ''anulado'') and e.entry_date between v_y.starts_on and p_fecha';
  v_a  text := 'and e.status in (''validado'', ''anulado'') and e.entry_date between greatest(v_z.desde, v_y.starts_on) and p_fecha   -- A21f';
  v_def text; v_n int;
begin
  v_def := pg_get_functiondef('public.conta_erp10_comprobar(uuid,date)'::regprocedure);
  if strpos(v_def, 'A21f') > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, v_de, ''))) / length(v_de);
  if v_n <> 1 then raise exception 'A21f: conta_erp10_comprobar no es la medida (% veces lo que se cambia, y era 1): no se toca.', v_n; end if;
  execute replace(v_def, v_de, v_a);
end $$;
