-- supabase/vuelta-atras/20261212T0105_a32_cobros_solo_en_sumied.down.sql
--
-- A32 · Vuelta atrás de la 0105: fuera la marca «solo en Sumied» y el disparador de lo facturado. Solo si ninguna línea se ha
-- apuntado ya solo en Sumied: si la hay, PARA y lo dice (sin la marca, esas líneas parecerían mandadas a Cegid sin número; no se
-- borra nada: volver atrás entonces es otra decisión).

set local lock_timeout = '3s';

do $$
declare v_n int;
begin
  select count(*) into v_n from public.conta_cegid_incidencia where solo_sumied;
  if v_n > 0 then
    raise exception 'A32 · No se vuelve atrás la 0105: % líneas están apuntadas solo en Sumied. No se borra nada.', v_n using errcode = '23514';
  end if;
end $$;

drop trigger if exists conta_cegid_incidencia_ya_facturada on public.conta_cegid_incidencia;
drop function if exists public._conta_qbo_linea_facturada();
alter table public.conta_cegid_incidencia drop constraint if exists conta_cegid_incidencia_solo_sumied_ck;
alter table public.conta_cegid_incidencia drop column if exists solo_sumied;
