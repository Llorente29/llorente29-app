-- supabase/migrations/20261214T1619_imp4_registro_existente.sql
--
-- IMP4 (Julio, 14/12) · Una columna nueva en el registro de cada importación (conta_erp10_empresa_importada), «existente»
-- (admite nulos): true cuando la importación trajo los libros a una empresa que YA estaba en el despacho (mismo N.I.F., o
-- importada antes con ese código) y no la dio de alta. La pantalla no ofrece «Eliminar» en esa fila: la empresa no es de la
-- importación. Solo AÑADE; se puede pasar dos veces seguidas. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1619_imp4_registro_existente.down.sql

alter table public.conta_erp10_empresa_importada add column if not exists existente boolean;
comment on column public.conta_erp10_empresa_importada.existente is
  'IMP4 · true: los libros se trajeron a una empresa que ya estaba en el despacho (mismo N.I.F. o importada antes); no la dio de alta esta importación.';
