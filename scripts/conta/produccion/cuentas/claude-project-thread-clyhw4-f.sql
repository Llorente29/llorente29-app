-- MIG1 · Cuántos clientes de ERP10 están en Sumied. SOLO LEE. Solo recuentos (T11). quieta: altas de una en una.
with z as materialized (
  select d.account_id, d.codigo, d.company_id, d.erp10, d.erp10_falta_desde is null viva, upper(regexp_replace(coalesce(d.erp10->>'nif', ''), '[^A-Za-z0-9]', '', 'g')) nif, coalesce(d.erp10->>'baja', '') baja,
         exists (select 1 from public.company c where c.id = d.company_id and c.is_active) dentro, coalesce(c2.is_active, false) activa, d.erp10_leida_en
    from public.conta_despacho_empresa d left join public.company c2 on c2.id = d.company_id
   where d.codigo is not null and d.erp10 is not null and not exists (select 1 from public.conta_erp10_salida_empresa s where s.company_id = d.company_id and s.es_pruebas)),
t as materialized (
  select z.*, case when nif ~ '^[0-9XYZKLM]' then 'a' when nif ~ '^[A-Z]' then 's' else 'n' end tipo,
         baja <> '' and (baja !~ '^\d{4}-\d{2}-\d{2}' or left(baja, 10) <= current_date::text) de_baja,
         (select a.lectura->>'estado' from public.conta_semaforo_autonomo a where a.account_id = z.account_id and a.codigo = z.codigo limit 1) lec,
         exists (select 1 from public.conta_semaforo_autonomo a where a.account_id = z.account_id and a.codigo = z.codigo) en_sem,
         exists (select 1 from public.conta_semaforo_autonomo a where a.account_id = z.account_id and a.codigo = z.codigo and a.leido_en is not null) leido,
         exists (select 1 from public.conta_semaforo_autonomo a where a.account_id = z.account_id and a.codigo = z.codigo and a.error is not null) con_error
    from z where viva),
v(o, clave, valor) as (values
  (1, 'códigos en ERP10', (select count(*) from t)), (2, 'de baja', (select count(*) from t where de_baja)), (3, 'activos', (select count(*) from t where not de_baja)),
  (4, 'dentro', (select count(*) from t where dentro)), (5, 'dentro, activos', (select count(*) from t where dentro and not de_baja)),
  (6, 'dentro: autónomos', (select count(*) from t where dentro and tipo = 'a')), (7, 'dentro: sociedades', (select count(*) from t where dentro and tipo = 's')),
  (8, 'faltan activos', (select count(*) from t where not dentro and not de_baja)), (9, 'faltan: autónomos', (select count(*) from t where not dentro and not de_baja and tipo = 'a')),
  (10, 'faltan: sociedades', (select count(*) from t where not dentro and not de_baja and tipo = 's')), (11, 'faltan: sin NIF', (select count(*) from t where not dentro and not de_baja and tipo = 'n')),
  (12, 'faltan autónomos: sin contabilidad', (select count(*) from t where not dentro and not de_baja and tipo = 'a' and coalesce(erp10->>'contabilidad', '') = '')),
  (13, 'faltan autónomos: en el semáforo', (select count(*) from t where not dentro and not de_baja and tipo = 'a' and en_sem)), (14, 'faltan autónomos: leídos', (select count(*) from t where not dentro and not de_baja and tipo = 'a' and leido)),
  (15, 'faltan autónomos: con error', (select count(*) from t where not dentro and not de_baja and tipo = 'a' and con_error)),
  (16, 'lista leída (AAMMDDHHMM UTC)', (select to_char(max(erp10_leida_en) at time zone 'UTC', 'YYMMDDHH24MI')::bigint from t)),
  (17, 'altas bloque: pendientes o en curso', (select count(*) from public.conta_alta_bloque_item where estado in ('pendiente', 'en_curso'))), (18, 'altas bloque: fallo', (select count(*) from public.conta_alta_bloque_item where estado = 'fallo')),
  (19, 'altas bloque: saltados', (select count(*) from public.conta_alta_bloque_item where estado = 'saltado')),
  (20, 'altas en los últimos 2 días', (select count(*) from public.conta_alta_bloque_item where alta_en > now() - interval '2 days')),
  (21, 'sociedades en cola', (select count(*) from public.conta_alta_sociedad where estado in ('pendiente', 'en_curso'))), (22, 'sociedades: fallo', (select count(*) from public.conta_alta_sociedad where estado = 'fallo')),
  (23, 'sociedades: dentro', (select count(*) from public.conta_alta_sociedad where estado = 'dentro')),
  (24, 'a punto', (select count(*) from public.conta_cliente_a_punto)), (25, 'con carpeta', (select count(*) from public.conta_cliente_a_punto where drive = 'encontrada')),
  (26, 'suben a ERP10', (select count(*) from public.conta_erp10_salida_empresa s join public.company c on c.id = s.company_id and c.is_active where s.encendida and not s.es_pruebas)),
  (27, 'en Sumied con código', (select count(*) from public.conta_erp10_salida_empresa s join public.company c on c.id = s.company_id and c.is_active where nullif(btrim(s.codigo_erp10), '') is not null and not s.es_pruebas)),
  (28, 'Drive: facturas', (select count(*) from public.conta_drive_fichero x join public.conta_drive_carpeta k on k.id = x.carpeta_id and k.automatica where x.estado = 'factura')),
  (29, 'Drive: errores', (select count(*) from public.conta_drive_fichero x join public.conta_drive_carpeta k on k.id = x.carpeta_id and k.automatica where x.estado = 'error')),
  (30, 'Drive: en lote', (select count(*) from public.conta_drive_lote)),
  (31, 'faltan: sociedades sin contabilidad', (select count(*) from t where not dentro and not de_baja and tipo = 's' and coalesce(erp10->>'contabilidad', '') = '')))
select clave, coalesce(valor, 0) valor from v order by o;
