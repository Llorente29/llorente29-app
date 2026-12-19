-- supabase/vuelta-atras/20261219T2200_uvkr1a_sel2_la_seleccion_manda.down.sql
-- SEL2 · vuelta atrás: fuera el candado y la de cinco parámetros; conta_notas_emitir(uuid,text,text) vuelve desde su respaldo.
drop function if exists public.conta_cobro_candado(uuid, text);
drop function if exists public.conta_notas_emitir(uuid, text, text, uuid[], bigint);
select public._restaurar_funcion('public.conta_notas_emitir(uuid,text,text)', '20261219T2200_uvkr1a_sel2_la_seleccion_manda');
revoke all on function public.conta_notas_emitir(uuid, text, text) from public, anon;
grant execute on function public.conta_notas_emitir(uuid, text, text) to authenticated, service_role;
