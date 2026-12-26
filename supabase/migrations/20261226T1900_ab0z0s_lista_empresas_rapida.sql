-- supabase/migrations/20261226T1900_ab0z0s_lista_empresas_rapida.sql
--
-- TIEMPOS (Julio, 26/12) · La lista de empresas del despacho (Selección de empresa y Despacho › Empresas) tardaba 1,7 s con la
-- base libre y unos 6 s con carga. Medido en producción, en una transacción revertida (QBO, 2.102 filas): de esos 1.712 ms,
-- 1.168 eran el bloque «cuentas_en_despacho», que llamaba a _conta_es_mi_despacho (otra función, con dos lecturas) por cada
-- fila de la lista (2.143). Arreglo: se calcula UNA vez la lista de despachos míos y se compara con ella. Mismo resultado:
-- ese bloque dio lo mismo con los dos métodos (jsonb igual) y baja de 1.168 ms a 5 ms.
--
-- cambia: public.conta_seleccion_empresas_de · prueba: supabase/staging/sql/20261226_ab0z0s_lista_empresas_rapida_prueba.sql
--   MISMA firma y cuerpo vigente con tres trozos cambiados (reemplazo exacto: si un trozo no está una sola vez, no se toca nada).
--   No cambia ninguna fila ni lo que ve nadie. Respaldo antes, para la vuelta atrás. Nada en el camino del pedido.

select public._respaldar_funcion('public.conta_seleccion_empresas_de(uuid)', '20261226T1900_ab0z0s_lista_empresas_rapida');

do $$
declare
  v_def text := pg_get_functiondef('public.conta_seleccion_empresas_de(uuid)'::regprocedure);
  v_antes text[] := array[
    E'  v_filas jsonb;\nbegin\n',
    'where c2.account_id = up.account_id and public._conta_es_mi_despacho(d.account_id)',
    'where d.company_id = c.id and public._conta_es_mi_despacho(d.account_id)'];
  v_nuevo text[] := array[
    E'  v_filas jsonb;\n  v_mis uuid[];\nbegin\n  -- TIEMPOS 26/12: los despachos míos, una sola vez (lo mismo que _conta_es_mi_despacho, pero no fila a fila).\n  select coalesce(array_agg(a.id), ''{}''::uuid[]) into v_mis from public.accounts a\n   where a.tax_advisor_since is not null and a.deleted_at is null and public._conta_es_de_la_cuenta(a.id);\n',
    'where c2.account_id = up.account_id and d.account_id = any(v_mis)',
    'where d.company_id = c.id and d.account_id = any(v_mis)'];
  i int; n int;
begin
  for i in 1..3 loop
    n := (length(v_def) - length(replace(v_def, v_antes[i], ''))) / length(v_antes[i]);
    if n <> 1 then raise exception 'TIEMPOS: el trozo % está % veces (debe ser 1). No se toca nada.', i, n; end if;
    v_def := replace(v_def, v_antes[i], v_nuevo[i]);
  end loop;
  execute v_def;
end $$;
