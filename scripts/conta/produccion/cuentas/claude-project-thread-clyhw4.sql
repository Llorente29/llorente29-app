-- scripts/conta/produccion/cuentas/claude-project-thread-clyhw4.sql
--
-- MIG1 · Los clientes que vienen de ERP10 y cómo está cada uno. SOLO LEE. Solo recuentos (T11), siempre las mismas filas.
-- La misma regla que conta_clientes_a_punto (que aún no existe al medir el antes).
-- quieta: solo se cuentan empresas y sus ajustes, que cambian al dar de alta o al decidir una persona, y el ensayo dura un par de minutos.
with z as materialized (
  select s.company_id, s.account_id, s.encendida, coalesce(p.tax_regime, 'sin') regimen,
         p.tax_regime in ('directa_normal', 'directa_simplificada', 'objetiva') autonomo,
         coalesce((select x.estado from public.conta_alta_bloque_item x where x.company_id = s.company_id or x.id = s.en_prueba_item
                    order by x.creado_en desc, x.id = s.en_prueba_item desc limit 1), '') not in ('pendiente', 'en_curso', 'fallo') acabada,
         (select ps.post_safe_invoices from public.company_purchase_setting ps where ps.company_id = s.company_id) solas,
         exists (select 1 from public.conta_drive_carpeta k where k.company_id = s.company_id) carpeta,
         (select d.party_id from public.conta_despacho_empresa d where d.company_id = s.company_id and d.account_id = s.account_id and d.party_id is not null limit 1) party,
         (select q.estado || case when q.diferencias = 0 then '' else '+' end from public.conta_erp10_cuadre q where q.company_id = s.company_id order by q.empezado_en desc limit 1) cuadre
    from public.conta_erp10_salida_empresa s join public.company c on c.id = s.company_id and c.is_active left join public.company_tax_profile p on p.company_id = s.company_id
   where nullif(btrim(s.codigo_erp10), '') is not null and not coalesce(s.es_pruebas, false) and public.cuenta_puede_salir(s.account_id)),
dd as (select count(*) filter (where estado = 'conectada') con, count(*) filter (where estado = 'conectada' and carpeta_madre_id is not null) madre from public.conta_drive_conexion)
select clave, valor from (values
  (1, 'con código de ERP10', (select count(*) from z)),
  (2, 'con su alta acabada', (select count(*) from z where acabada)),
  (3, 'autónomos, alta acabada, sin decidir: se encienden', (select count(*) from z where acabada and autonomo and solas is null)),
  (4, 'autónomos en módulos', (select count(*) from z where regimen = 'objetiva')),
  (5, 'ya decidido: encendido', (select count(*) from z where solas)),
  (6, 'ya decidido: apagado', (select count(*) from z where not solas)),
  (7, 'se les busca carpeta', (select count(*) from z where acabada and not carpeta)),
  (8, 'de ellos, con carpeta de cliente apuntada', (select count(*) from z where acabada and not carpeta and exists (select 1 from public.conta_drive_cliente k where k.account_id = z.account_id and k.party_id = z.party))),
  (9, 'de ellos, sin cliente unido', (select count(*) from z where acabada and not carpeta and party is null)),
  (10, 'despachos con Drive conectado', (select con from dd)), (11, 'y con CLIENTES', (select madre from dd)),
  (12, 'traída sola encendida', (select count(*) from public.conta_erp10_traida_libros_cuenta where modo = 'encendido')),
  (13, 'traída sola en mirar', (select count(*) from public.conta_erp10_traida_libros_cuenta where modo = 'mirar')),
  (14, 'autónomos con la salida encendida', (select count(*) from z where encendida and autonomo)),
  (15, 'de ellos, su último cuadre cuadra', (select count(*) from z where encendida and autonomo and cuadre = 'cuadra')),
  (16, 'de ellos, no cuadra', (select count(*) from z where encendida and autonomo and cuadre like 'no_cuadra%')),
  (17, 'de ellos, no se pudo o nunca', (select count(*) from z where encendida and autonomo and (cuadre is null or cuadre like 'no_se_pudo%')))
) v(o, clave, valor) order by o;
