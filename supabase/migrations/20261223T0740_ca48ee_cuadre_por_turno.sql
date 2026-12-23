-- supabase/migrations/20261223T0740_ca48ee_cuadre_por_turno.sql
-- cambia: public.conta_erp10_cuadre_reservar · prueba: supabase/staging/sql/20261223_ca48ee_cuadre_por_turno_prueba.sql
--
-- El cuadre de cada noche con ERP10, por turno. Empezaba siempre por las mismas empresas (por su identificador) y en una noche no caben todas:
-- la del 23/12 pasó 78 y dejó sin mirar 159 de los autónomos recién subidos, que ninguna noche habrían llegado a su primer cuadre.
-- Entre las que llevan los mismos intentos esta noche (LOTE22), van ahora primero las que nunca se han cuadrado y luego las que hace más
-- noches que no se miran. Solo cambia el orden. Vuelta atrás: supabase/vuelta-atras/20261223T0740_ca48ee_cuadre_por_turno.down.sql
do $$
declare
  v_firma constant text := 'public.conta_erp10_cuadre_reservar(date,uuid)'; v_def text := pg_get_functiondef(to_regprocedure(v_firma));
  v_antes constant text := '     order by p.intentos, p.company_id'; v_ahora constant text := '     order by p.intentos, (select max(c.noche) from public.conta_erp10_cuadre c where c.company_id = p.company_id and c.origen = ''noche'' and c.noche < v_noche) nulls first, p.company_id';
begin
  if strpos(v_def, v_ahora) > 0 then return; end if;   -- ya pasó
  if (length(v_def) - length(replace(v_def, v_antes, ''))) / length(v_antes) <> 1 then raise exception 'conta_erp10_cuadre_reservar no es la medida: no se toca.'; end if;
  perform public._respaldar_funcion(v_firma, '20261223T0740_ca48ee_cuadre_por_turno');
  execute replace(v_def, v_antes, v_ahora);
end $$;
