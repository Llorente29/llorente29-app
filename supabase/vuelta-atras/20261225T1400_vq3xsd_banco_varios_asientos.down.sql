-- supabase/vuelta-atras/20261225T1400_vq3xsd_banco_varios_asientos.down.sql
-- Vuelta atrás: las cinco funciones byte a byte como estaban y fuera lo nuevo. Con algún movimiento enlazado con varios asientos se niega: deshazlo antes en Bancos.
do $$ begin
  if exists (select 1 from public.bank_match where parte > 1) then
    raise exception 'Bancos, vuelta atrás: hay movimientos enlazados con varios asientos (o que lo estuvieron). Mira antes qué se hace con ellos.';
  end if;
end $$;
select public._restaurar_funcion('public.bank_casar(uuid,jsonb,text,text,jsonb,text,uuid)', '20261225T1400_vq3xsd_banco_varios_asientos');
select public._restaurar_funcion('public.bank_deshacer(uuid,text)', '20261225T1400_vq3xsd_banco_varios_asientos');
select public._restaurar_funcion('public._bank_casado_soltar(uuid,text,text)', '20261225T1400_vq3xsd_banco_varios_asientos');
select public._restaurar_funcion('public.conta_cierre_bloque_justificantes(uuid,date)', '20261225T1400_vq3xsd_banco_varios_asientos');
select public._restaurar_funcion('public.bank_historial(uuid,date)', '20261225T1400_vq3xsd_banco_varios_asientos');
drop function if exists public._bank_enlazar_varios(uuid, uuid[], text, text, text, uuid);
drop function if exists public.bank_asientos_juntos(uuid, date, date);
create unique index if not exists bank_match_uno_vivo on public.bank_match using btree (movement_id) where (status = 'vivo');
drop index if exists public.bank_match_parte_viva;
alter table public.bank_match drop constraint if exists bank_match_parte_check;
alter table public.bank_match drop column if exists parte;
