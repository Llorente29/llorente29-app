-- supabase/migrations/20261214T1620_imp4_volver_a_importar.sql
--
-- IMP4 (Julio, 14/12) · «IMPORTACIÓN EMPRESA» SE PUEDE VOLVER A PASAR: la misma empresa de ERP10 (el mismo código) se importa
-- otra vez más adelante, con un fichero más nuevo, y trae solo lo nuevo (la clave de ERP10 no duplica nada). Y una empresa
-- que ya estaba en el despacho con el mismo N.I.F. recibe los libros de ERP10 sin darla de alta otra vez.
--
--   1. El registro de cada importación (conta_erp10_empresa_importada) deja de ser UNO por código: cada importación tiene el
--      suyo (la de antes queda como estaba, con su resultado). Lo que sigue siendo uno solo es la importación EN MARCHA de un
--      código (estado «importando»): dos a la vez del mismo código no pueden ir. Es cambiar un índice único: DESTRUYE (se
--      borra el de antes y se crea el nuevo), y por eso pide «autorizo». El índice nuevo admite todo lo que admitía el de
--      antes (es más estrecho: solo las que están «importando»).
--   (La columna «existente» del registro va aparte, en la 1619, que solo añade.)
--
-- Medido en producción en solo lectura el 14/12 a las 16:50: conta_erp10_empresa_importada tiene 0 filas (ninguna importación
-- todavía): el índice nuevo se crea sin nada que comprobar. Nada en el camino del pedido. Se puede pasar dos veces seguidas.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1620_imp4_volver_a_importar.down.sql

drop index if exists public.conta_erp10_empresa_importada_una;
create unique index if not exists conta_erp10_empresa_importada_en_marcha
  on public.conta_erp10_empresa_importada (account_id, codigo) where estado = 'importando';
comment on index public.conta_erp10_empresa_importada_en_marcha is
  'IMP4 · Una sola importación EN MARCHA por código de ERP10 y despacho; las hechas se guardan todas (volver a importar trae lo nuevo).';
