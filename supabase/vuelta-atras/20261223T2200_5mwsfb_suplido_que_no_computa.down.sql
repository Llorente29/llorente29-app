-- supabase/vuelta-atras/20261223T2200_5mwsfb_suplido_que_no_computa.down.sql
-- Vuelta atrás del DIF10 (la columna), detrás de la de la 2210. ANTES hay que publicar el front de antes: el del DIF10 la pide al leer las emitidas.
-- Si ya hay suplidos marcados, para: quitarla los metería en la 01 del 130.
-- sin prueba con datos: la columna nace falsa en todas; con alguna marcada, no la quita.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_estimacion_emitida' and column_name = 'suplido_no_computa') then
    if exists (select 1 from public.conta_estimacion_emitida where suplido_no_computa) then
      raise exception 'DIF10: hay emitidas con el suplido marcado como que no computa: la columna no se quita.';
    end if;
    alter table public.conta_estimacion_emitida drop column suplido_no_computa;
  end if;
end $$;
