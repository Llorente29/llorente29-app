-- Vuelta atrás de la 20270102T0500 (MUD1). Si hay una mudanza sin deshacer, para: primero se deshace (su propia vuelta atrás).
-- Si ya deshecha queda algún documento que entró mientras tanto (su PDF está en la otra carpeta), se quedan el registro y la regla que lo admite, que no hacen nada más.
set local lock_timeout = '5s';
do $$ begin
  if to_regclass('public.conta_mudanza') is null then return; end if;
  if exists (select 1 from public.conta_mudanza where deshecha_en is null) then raise exception 'MUD1: hay empresas pasadas de cuenta. Deshaz eso antes.'; end if;
  drop function if exists public._conta_carpeta_mudada(text);
  drop function if exists public._conta_cuenta_pasar_deshacer(uuid);
  drop function if exists public._conta_cuenta_pasar(uuid, uuid, text);
  drop function if exists public._conta_mud_cruces(uuid, uuid);
  drop function if exists public._conta_mud_foto(uuid[]);
  drop function if exists public._conta_mud_cambiar(uuid, text, text[], text, text, text);
  drop function if exists public._conta_mud_clave(text);
  drop table if exists public.conta_mudanza_fila;
  if exists (select 1 from public.document_inbox where file_path not like account_id::text || '/%') then return; end if;
  alter table public.document_inbox drop constraint if exists document_inbox_check4;
  alter table public.document_inbox add constraint document_inbox_check4 check (file_path is null or file_path like account_id::text || '/%');
  drop function if exists public._conta_ruta_mudada(uuid, text);
  drop table if exists public.conta_mudanza;
end $$;
