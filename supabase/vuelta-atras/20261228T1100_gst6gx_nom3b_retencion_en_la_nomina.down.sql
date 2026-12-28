-- Vuelta atrás de 20261228T1100 (NOM3b): deja las cuatro funciones como estaban y quita _nom_anio. Los meses ya calculados se quedan y piden recalcular.
-- Se para si alguien ha quitado una retención puesta a mano (pct nulo): antes no se podía guardar y no se borra lo que ha hecho una persona.
set local lock_timeout = '10s';
do $$ begin
  if exists (select 1 from public.lab_retencion_confirmada where pct is null) then raise exception 'NOM3b: hay personas que han vuelto a la retención calculada. No se quita.'; end if;
end $$;
select public._restaurar_funcion('public._nom_personas(uuid,uuid,integer,integer,uuid[])', '20261228T1100');
select public._restaurar_funcion('public._nom_motor()', '20261228T1100');
select public._restaurar_funcion('public.nom_confirmar(uuid,integer,integer,jsonb)', '20261228T1100');
select public._restaurar_funcion('public.nom_confirmar_ver(uuid,integer,integer)', '20261228T1100');
comment on function public.nom_confirmar(uuid, int, int, jsonb) is 'NOM2d (27/12/2026). Una persona confirma (o cambia) el sueldo y la retención antes de calcular. Pide Laboral, modificar, en esa empresa. No cambia nada en Cegid.';
drop function if exists public._nom_anio(uuid, uuid, int, int, uuid[]);
alter table public.lab_retencion_confirmada alter column pct set not null;
comment on column public.lab_retencion_confirmada.pct is null;
