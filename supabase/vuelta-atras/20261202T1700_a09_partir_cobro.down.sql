-- supabase/vuelta-atras/20261202T1700_a09_partir_cobro.down.sql
--
-- Vuelta atrás de la 1700 (A09): conta_qbo_emitir como estaba (desde el respaldo de la 1700), fuera conta_banco_partir y
-- _conta_cifras_como_cegid, y fuera las columnas de las líneas partidas. Si ya hay alguna línea partida guardada (una decisión
-- o una línea mandada con su precio), NO se quitan las columnas: se para y se mira a mano (quitarlas cambiaría lo que se
-- factura de ese cobro).

select public._restaurar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261202T1700_a09_partir_cobro');
drop function if exists public.conta_banco_partir(uuid, text, int, jsonb);
drop function if exists public._conta_cifras_como_cegid(jsonb);
do $$ begin
  if exists (select 1 from public.conta_banco_decision_linea where precio is not null)
     or exists (select 1 from public.conta_cegid_incidencia where precio is not null) then
    raise exception 'A09 · vuelta atrás: hay cobros repartidos con su cantidad y su precio; las columnas no se quitan. Míralo a mano.';
  end if;
end $$;
alter table public.conta_banco_decision_linea drop constraint if exists conta_banco_decision_linea_partida_check;
alter table public.conta_banco_decision_linea drop column if exists retencion, drop column if exists precio, drop column if exists cantidad;
alter table public.conta_cegid_incidencia drop constraint if exists conta_cegid_incidencia_partida_check;
alter table public.conta_cegid_incidencia drop column if exists retencion_cent, drop column if exists precio, drop column if exists cantidad;
