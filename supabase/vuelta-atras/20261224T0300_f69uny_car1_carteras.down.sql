-- supabase/vuelta-atras/20261224T0300_f69uny_car1_carteras.down.sql
--
-- CAR1 · Vuelta atrás de la 0300: fuera las cuatro tablas y la columna. Si ya hay carteras, se niega: se perderían.
-- sin prueba con datos: solo quita lo nuevo y restaura funciones respaldadas; la vuelta se probó en local aplicando, deshaciendo y aplicando.
set local lock_timeout = '20s';
do $$ begin
  if to_regclass('public.conta_crm_cartera') is not null and (exists (select 1 from public.conta_crm_cartera where borrado_at is null)
      or exists (select 1 from public.conta_crm_cliente_responsable where cartera_id is not null and estado = 'propuesta')) then
    raise exception 'CAR1 vuelta atrás: ya hay carteras o clientes a la espera. Hay que mirarlos a mano antes.';
  end if;
end $$;
alter table public.conta_crm_cliente_responsable drop column if exists cartera_adoptada;
alter table public.conta_crm_cliente_responsable drop column if exists cartera_id;
drop table if exists public.conta_crm_cartera_cambio;
drop table if exists public.conta_crm_cartera_ajuste;
drop table if exists public.conta_crm_cartera_cliente;
drop table if exists public.conta_crm_cartera;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
