-- Vuelta atrás de LAB3a: quita la función y su clasificación. No hay datos que devolver.
drop function if exists public.lab_despacho_personas();
delete from public.conta_acceso_recurso where tipo = 'rpc' and recurso = 'lab_despacho_personas';
