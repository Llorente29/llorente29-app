-- supabase/vuelta-atras/20261210T2331_k14f_corrige_casados.down.sql
--
-- K14f · Vuelta atrás de la 20261210T2331: las dos entradas de QBO y sus cuotas pagadas por el banco, EXACTAMENTE como
-- estaban, desde el respaldo que guardó la 2331 (public.conta_k14f_respaldo, las filas enteras): cada columna de cada
-- entrada; las cuotas, las mismas filas (se quitan las que no estaban y vuelven las que se quitaron). Después, fuera la
-- tabla del respaldo. Sin respaldo (la 2331 no tocó nada: no estaban las entradas), no hace nada.
do $$
declare
  v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_cols text; v_rcols text; x record;
begin
  if to_regclass('public.conta_k14f_respaldo') is null then return; end if;
  if exists (select 1 from public.conta_k14f_respaldo where tabla = 'conta_banco_cobro') then
    select string_agg(format('%I', column_name), ', ' order by ordinal_position), string_agg(format('r.%I', column_name), ', ' order by ordinal_position)
      into v_cols, v_rcols
      from information_schema.columns where table_schema = 'public' and table_name = 'conta_banco_cobro' and column_name <> 'movement_id';
    for x in select clave, fila from public.conta_k14f_respaldo where tabla = 'conta_banco_cobro' loop
      execute format('update public.conta_banco_cobro t set (%s) = (select %s from jsonb_populate_record(null::public.conta_banco_cobro, $1) r) where t.movement_id = $2', v_cols, v_rcols)
        using x.fila, x.clave::uuid;
    end loop;
    -- Las cuotas de esas entradas: las de antes, y solo esas.
    delete from public.conta_banco_cobro_recibo r
     where r.company_id = v_qbo and r.movement_id in (select clave::uuid from public.conta_k14f_respaldo where tabla = 'conta_banco_cobro')
       and not exists (select 1 from public.conta_k14f_respaldo k where k.tabla = 'conta_banco_cobro_recibo' and k.clave = r.gc_id);
    insert into public.conta_banco_cobro_recibo
    select (jsonb_populate_record(null::public.conta_banco_cobro_recibo, k.fila)).* from public.conta_k14f_respaldo k where k.tabla = 'conta_banco_cobro_recibo'
    on conflict (company_id, gc_id) do nothing;
  end if;
  drop table public.conta_k14f_respaldo;
end $$;
