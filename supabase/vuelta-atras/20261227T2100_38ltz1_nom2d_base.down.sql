-- Vuelta atrás de 20261227T2100 (NOM2d, base): quita lo nuevo y deja _nom_personas como la puso LAB9b, y _nom_motor y nom_mes_ver como las puso NOM2c.
-- Los sueldos ya confirmados se quedan, con su historial en lab_cambio. Se para si hay retenciones confirmadas: no se borra lo que ha hecho una persona.
set local lock_timeout = '10s';
do $$ declare n bigint; begin
  if to_regclass('public.lab_retencion_confirmada') is not null then
    execute 'select count(*) from public.lab_retencion_confirmada' into n;
    if n > 0 then raise exception 'NOM2d: hay % retenciones confirmadas. No se quita.', n; end if;
  end if;
end $$;
drop function if exists public.nom_confirmar(uuid, int, int, jsonb);
drop function if exists public.nom_confirmar_ver(uuid, int, int);
drop function if exists public._nom_sueldo_trozos(uuid, uuid, boolean, date, date);

select public._restaurar_funcion('public._nom_personas(uuid,uuid,int,int,uuid[])', '20261227T2100_38ltz1_nom2d_base');
select public._restaurar_funcion('public._nom_motor()', '20261227T2100_38ltz1_nom2d_base');
select public._restaurar_funcion('public.nom_mes_ver(uuid,int,int)', '20261227T2100_38ltz1_nom2d_base');
drop function if exists public._nom_mes_anterior(uuid, int, int);
drop table if exists public.lab_retencion_confirmada;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
