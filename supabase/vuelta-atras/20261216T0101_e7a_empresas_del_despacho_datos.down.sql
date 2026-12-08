-- supabase/vuelta-atras/20261216T0101_e7a_empresas_del_despacho_datos.down.sql
-- E7a · vuelta atrás de la 0101: fuera las filas que puso (las que nadie ha cambiado después: sin responsable y con la
-- fecha de cambio igual a la de alta). Va antes que la de la 0100, que se lleva la tabla entera.
delete from public.conta_despacho_empresa
 where responsable_id is null and cambiado_en = creado_en and creado_por is null;
