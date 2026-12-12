-- supabase/migrations/20261208T0900_k13r_motivos_de_quien_otra_vez.sql
--
-- K13r · «Asientos para revisar» vuelve a salir «—» en el «Te toca hoy» del Inicio (e2e de la noche de main, m01/marco:80,
-- run 47807031722 del 07/12, y la 47973255296 del 08/12). Es el mismo fallo que arregló la K13m (0720, #799, 24/11), que
-- volvió con la X14d (1132, #811, 25/11): la X14d reescribió conta_motivos_para_validar entera desde un cuerpo de antes
-- de la 0720, con las dos llamadas a la interna public._conta_de_quien. Medido en staging-conta (08/12, solo lectura):
-- la función vigente tiene 2 llamadas a _conta_de_quien y 0 a conta_de_quien_es.
--
-- cambia: public.conta_motivos_para_validar · prueba: supabase/staging/sql/20261208_k13r_motivos_de_quien_prueba.sql
--   conta_motivos_para_validar corre con los permisos de quien la llama (no es security definer); _conta_de_quien solo la
--   ejecuta service_role. Llamada por una persona (conta_esperan → conta_pendientes) da «permission denied for function
--   _conta_de_quien» (403 en la e2e) y el contador de asientos sale null: «—» en el Inicio y nada de asientos en la línea
--   de estado. Como la 0720: las dos llamadas pasan a public.conta_de_quien_es, la de la pantalla (la misma respuesta,
--   para una factura de tu cuenta o service_role).
--
-- Con la MISMA firma y su cuerpo vigente (con lo de la X14d y la X14n) con solo las dos llamadas cambiadas; respaldo
-- antes, para la vuelta atrás. Si ya está pasada, no hace nada; si el cuerpo no es el medido (no hay exactamente 2
-- llamadas), para sin tocar nada. Nada en el camino del pedido. No escribe en ninguna fila.

select public._respaldar_funcion('public.conta_motivos_para_validar(uuid)', '20261208T0900_k13r_motivos_de_quien_otra_vez');

do $$
declare
  v_def text := pg_get_functiondef('public.conta_motivos_para_validar(uuid)'::regprocedure);
  v_viejo constant text := 'public._conta_de_quien(v_e.source_id)';
  v_n int;
begin
  if strpos(v_def, 'public.conta_de_quien_es(v_e.source_id)') > 0 and strpos(v_def, v_viejo) = 0 then return; end if;   -- ya pasada
  v_n := (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo);
  if v_n <> 2 then
    raise exception 'K13r: conta_motivos_para_validar no es la medida (% llamadas a _conta_de_quien, y eran 2): no se toca.', v_n;
  end if;
  execute replace(v_def, v_viejo, 'public.conta_de_quien_es(v_e.source_id)');
end $$;
