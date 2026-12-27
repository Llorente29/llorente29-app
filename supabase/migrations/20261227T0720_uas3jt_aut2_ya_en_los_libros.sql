-- supabase/migrations/20261227T0720_uas3jt_aut2_ya_en_los_libros.sql
--
-- AUT2 (Julio, 27/12: «este es un autónomo») · «Facturas recibidas» de un autónomo en estimación da por pendiente lo que ya está guardado en su
-- libro de gastos: su lista solo da por hecha la que tiene un asiento validado, y un autónomo no hace asientos.
--
-- Solo AÑADE una función de lectura: dice si una recibida está guardada en los libros de una empresa en estimación. No cambia ninguna pantalla,
-- no escribe en ninguna fila y no la llama nadie todavía.
-- Vuelta atrás: supabase/vuelta-atras/20261227T0720_uas3jt_aut2_ya_en_los_libros.down.sql

create or replace function public._conta_recibida_en_libros(p_company uuid, p_invoice uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public._conta_303_estimacion(p_company) and exists (
    select 1 from public.conta_estimacion_grupo g
     where g.company_id = p_company and g.documento = 'recibida' and g.documento_id = p_invoice)
$$;
revoke all on function public._conta_recibida_en_libros(uuid, uuid) from public, anon, authenticated;
comment on function public._conta_recibida_en_libros(uuid, uuid) is
  'AUT2 (27/12) · ¿Está esta recibida guardada en los libros de una empresa en estimación? Solo lee.';
