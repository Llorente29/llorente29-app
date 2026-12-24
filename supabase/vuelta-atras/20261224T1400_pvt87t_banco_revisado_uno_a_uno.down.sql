-- supabase/vuelta-atras/20261224T1400_pvt87t_banco_revisado_uno_a_uno.down.sql
-- Vuelta atrás de la A22c: la lectura de Bancos › Sin justificante, de su respaldo, y fuera la tabla (se niega si aún tiene revisiones).
do $$ begin
  if exists (select 1 from public.conta_justificante_revision) then
    raise exception 'Hay movimientos revisados: primero la vuelta atrás de sus datos.';
  end if;
end $$;
select public._restaurar_funcion('public.conta_banco_justificantes_datos(uuid, date, date)', '20261224T1400_pvt87t_banco_revisado_uno_a_uno');
drop table public.conta_justificante_revision;
