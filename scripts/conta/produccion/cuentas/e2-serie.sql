-- scripts/conta/produccion/cuentas/e2-serie.sql
-- E2 (0400) · LO QUE CUENTA LA TANDA. SOLO LEE. La función que cambia, las nuevas y la tabla del borrado.
select clave, valor from (
  -- quieta: solo la cambia esta tanda
  select 1 o, 'Huella de conta_factura_descartar' clave, md5(pg_get_functiondef('public.conta_factura_descartar(uuid,text,text)'::regprocedure)) valor
  union all
  select 2, 'Tabla conta_documento_borrado',
         case when to_regclass('public.conta_documento_borrado') is not null then 'está' else 'no está' end
  union all
  select 3, 'Funciones nuevas de la E2',
         (select count(*)::text from pg_proc where pronamespace = 'public'::regnamespace
            and proname in ('conta_serie_documentos', 'conta_asiento_por_que_no_borrar', 'conta_asiento_borrar', 'conta_documento_borrado_deshacer'))
) x order by o;
