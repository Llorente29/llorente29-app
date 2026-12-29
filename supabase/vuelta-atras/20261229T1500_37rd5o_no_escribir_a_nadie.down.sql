-- supabase/vuelta-atras/20261229T1500_37rd5o_no_escribir_a_nadie.down.sql
-- Vuelta atrás de NOE1. Se niega si ya hay gente en la lista con «todas»: se desprotegería.
do $$ begin
  if exists (select 1 from public.conta_crm_no_escribir where todas) then raise exception 'NOE1 vuelta atrás: hay contactos protegidos para todo Sumied. Mirarlo a mano antes.'; end if;
end $$;
drop trigger if exists conta_crm_no_escribir_clave on public.conta_crm_no_escribir;
drop function if exists public._emb10_t_clave();
drop trigger if exists conta_crm_canal_mensaje_noe1 on public.conta_crm_canal_mensaje;
drop function if exists public._noe1_t_mensaje();
drop function if exists public.conta_no_escribir_quitar(uuid, text[]);
drop function if exists public.conta_no_escribir_poner(uuid, text[], text, boolean);
drop function if exists public.conta_puede_escribir(uuid, text);
drop function if exists public.conta_clave_contacto(text);
alter table public.conta_crm_no_escribir drop column if exists pedido_por, drop column if exists todas, drop column if exists motivo;
