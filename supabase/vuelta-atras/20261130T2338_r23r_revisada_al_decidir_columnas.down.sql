-- supabase/vuelta-atras/20261130T2338_r23r_revisada_al_decidir_columnas.down.sql
--
-- Vuelta atrás de la 2338 (R23r): fuera las dos columnas de «Revisada al decidir», si ninguna revisión las usa (si alguna
-- las usa, PARA: primero se deshace la 2345). Va después de la de la 2340 (los disparadores las escriben).

do $columnas$ begin
  if exists (select 1 from public.conta_factura_revision where por_decision is not null or decision_at is not null) then
    raise exception 'R23r · 2338 vuelta atrás: hay revisiones al decidir; deshaz antes la 2345.';
  end if;
end $columnas$;
alter table public.conta_factura_revision drop column if exists por_decision;
alter table public.conta_factura_revision drop column if exists decision_at;
