-- supabase/vuelta-atras/20261205T0940_k13r_eje_plataforma.down.sql
-- K13r · vuelta atrás de la 0940: la regla de los ejes vuelve a ('local', 'marca'). Antes, las filas de la plataforma que
-- se hayan encendido entre medias (solo esas: sin fila, apagado; lo guardado en las líneas de gasto se queda).
delete from public.conta_eje_analitico where eje = 'plataforma';
alter table public.conta_eje_analitico drop constraint if exists conta_eje_analitico_eje_check;
alter table public.conta_eje_analitico add constraint conta_eje_analitico_eje_check check (eje in ('local', 'marca'));
comment on table public.conta_eje_analitico is
  'S01 (17/10): los ejes de analítica de cada empresa (local → journal_line.location_id, marca → journal_line.brand_id). Sin fila = apagado: ni se pide ni se enseña, pero lo guardado se queda.';
