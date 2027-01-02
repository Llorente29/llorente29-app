-- Vuelta atrás de la 20270102T0500 (MUD1). Si hay una mudanza sin deshacer, para: primero se deshace (su propia vuelta atrás).
set local lock_timeout = '5s';
do $$ begin
  if to_regclass('public.conta_mudanza') is not null and exists (select 1 from public.conta_mudanza where deshecha_en is null) then
    raise exception 'MUD1: hay empresas pasadas de cuenta. Deshaz eso antes.'; end if;
end $$;
drop function if exists public._conta_carpeta_mudada(text);
drop function if exists public._conta_cuenta_pasar_deshacer(uuid);
drop function if exists public._conta_cuenta_pasar(uuid, uuid, text);
drop function if exists public._conta_mud_cruces(uuid, uuid);
drop function if exists public._conta_mud_foto(uuid[]);
drop function if exists public._conta_mud_cambiar(uuid, text, text[], text, text, text);
drop function if exists public._conta_mud_clave(text);
drop table if exists public.conta_mudanza_fila;
drop table if exists public.conta_mudanza;
