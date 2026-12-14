-- scripts/conta/produccion/cuentas/m130-modelos.sql
--
-- M130 · El modelo 130 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1045 añade tablas, una columna que admite
-- nulos y funciones; la 1046 reemplaza conta_banco_est_contador. Se mide que no se mueve nada de lo que ya hay: el perfil
-- fiscal de las empresas (régimen), los meses bloqueados, lo revisado en el banco y las comisiones de GoCardless. Huellas
-- de tabla entera (regla 9: se etiquetan como tales) y una fila por cuenta. Con el corte de las 11:00 del 14/12 (W06).
-- M130b · La 1310 añade la tabla de las llegadas y un disparador en conta_estimacion_grupo: se mide también que no se mueve
-- ninguna guardada de los libros (grupo y actividad de cada factura).
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · perfil fiscal (empresa, régimen): filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', p.company_id, p.account_id, p.tax_regime), ';' order by p.company_id)), 12), 'ninguna') valor
    from public.company_tax_profile p join public.company c on c.id = p.company_id and c.created_at < timestamptz '2026-12-14 11:00:00+01'
  union all
  select 0, null, 'todas las cuentas · meses bloqueados vivos: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', l.company_id, l.month), ';' order by l.company_id, l.month)), 12), 'ninguno')
    from public.fiscal_period_lock l where l.reopened_at is null and l.locked_at < timestamptz '2026-12-14 11:00:00+01'
  union all
  select 0, null, 'todas las cuentas · revisiones del banco (estimación): filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', v.movement_id, v.estado), ';' order by v.movement_id)), 12), 'ninguna')
    from public.conta_banco_revision v where v.cuando < timestamptz '2026-12-14 11:00:00+01'
  union all
  select 0, null, 'todas las cuentas · comisiones de GoCardless: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', k.id, k.estado, k.importe), ';' order by k.id)), 12), 'ninguna')
    from public.conta_banco_comision k where k.creada_en < timestamptz '2026-12-14 11:00:00+01'
  union all
  select 0, null, 'todas las cuentas · facturas guardadas en los libros (estimación): filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', g.documento, g.documento_id, g.grupo, g.actividad_id), ';' order by g.documento, g.documento_id)), 12), 'ninguna')
    from public.conta_estimacion_grupo g where g.cambiado_en < timestamptz '2026-12-14 11:00:00+01'
  union all
  select 1, p.account_id, 'cuenta ' || p.account_id || ' · empresas por régimen', string_agg(coalesce(p.tax_regime, 'plan_general') || ' ' || p.n, ', ' order by p.tax_regime)
    from (select p.account_id, p.tax_regime, count(*) n from public.company_tax_profile p join public.company c on c.id = p.company_id and c.created_at < timestamptz '2026-12-14 11:00:00+01' group by 1, 2) p
   group by p.account_id
) t order by o, account_id, clave;
