-- supabase/vuelta-atras/20261224T0301_f69uny_car1_carteras_enlace.down.sql
--
-- CAR1 · Vuelta atrás de la 0301: proponer, _fundir y separar vuelven del respaldo; fuera los dos disparadores y las
-- funciones de carteras. Las filas de responsables que puso una cartera se quedan como están. Va ANTES que la de la 0300.
-- sin prueba con datos: solo quita lo nuevo y restaura funciones respaldadas; la vuelta se probó en local aplicando, deshaciendo y aplicando.
set local lock_timeout = '20s';
-- La misma guarda que la de la 0300: cada .down va en su transacción y no puede quedar a medias.
do $$ begin
  if to_regclass('public.conta_crm_cartera') is not null and (exists (select 1 from public.conta_crm_cartera where borrado_at is null)
      or exists (select 1 from public.conta_crm_cliente_responsable where cartera_id is not null and estado = 'propuesta')) then
    raise exception 'CAR1 vuelta atrás: ya hay carteras o clientes a la espera. Hay que mirarlos a mano antes.';
  end if;
end $$;
select public._restaurar_funcion('public.conta_crm_cliente_responsable_proponer(uuid)', '20261224T0301_f69uny_car1_carteras_enlace');
select public._restaurar_funcion('public._conta_crm_persona_fundir(uuid,uuid,uuid)', '20261224T0301_f69uny_car1_carteras_enlace');
select public._restaurar_funcion('public.conta_crm_persona_separar(uuid,uuid)', '20261224T0301_f69uny_car1_carteras_enlace');
select public._restaurar_funcion('public._conta_crm_bch_t_cliente_responsable()', '20261224T0301_f69uny_car1_carteras_enlace');
drop trigger if exists conta_crm_persona_car1_usuario on public.conta_crm_persona;
drop trigger if exists conta_crm_persona_car1_baja on public.conta_crm_persona;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace
      and (p.proname ~ '^_?conta_crm_cartera(_|s$)' and p.proname <> 'conta_crm_cartera_de'
           or p.proname in ('_conta_crm_persona_al_tener_usuario', '_conta_crm_persona_t_usuario', '_conta_crm_persona_t_baja')) loop
    execute format('drop function %s', f);
  end loop;
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
