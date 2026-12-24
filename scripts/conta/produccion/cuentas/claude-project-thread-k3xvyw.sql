-- scripts/conta/produccion/cuentas/claude-project-thread-k3xvyw.sql
--
-- REN4 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Solo recuentos (T11). No cambia ninguna fila: todo tiene que salir igual.
-- quieta: del 3 al 12 solo cuentan los autónomos del despacho y su régimen, que cambian al dar de alta o al decidir una persona, y el ensayo dura
-- un par de minutos. Sirven además para decidir si el motor de Renta tiene que calcular los módulos (encargo de Julio del 24/12).
with a as materialized (
  select distinct on (c.id) c.id, t.tax_regime regimen, e.party_id, coalesce(e.erp10 ->> 'renta', '') = 'true' renta,
         coalesce(s.estado = 'activo', false) activo, c.fiscal_postal_code like '28%' madrid
    from public.conta_despacho_empresa e
    join public.company c on c.id = e.company_id and c.account_id = e.account_id
    join public.company_tax_profile t on t.company_id = c.id and t.account_id = e.account_id
    left join public.conta_crm_cliente_estado s on s.party_id = e.party_id and s.account_id = e.account_id
   where e.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and t.tax_regime in ('directa_normal', 'directa_simplificada', 'objetiva')
   order by c.id, e.creado_en),
m as materialized (
  select x.company_id, x.modelo from public.conta_modelo_fraccionado x
   where x.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and x.ejercicio = 2026 and x.estado = 'presentado' group by 1, 2)
select clave, valor from (values
  (1, 'todas las cuentas · declaraciones de renta', (select count(*) from public.conta_renta_declaracion where creado_at < timestamptz '2026-12-24 00:00:00+01')),
  (2, 'todas las cuentas · datos de renta', (select count(*) from public.conta_renta_dato where creado_at < timestamptz '2026-12-24 00:00:00+01')),
  (3, 'el despacho · en directa', (select count(*) from a where regimen <> 'objetiva')),
  (4, 'el despacho · en módulos', (select count(*) from a where regimen = 'objetiva')),
  (5, 'el despacho · en directa, con ficha de cliente', (select count(*) from a where regimen <> 'objetiva' and party_id is not null)),
  (6, 'el despacho · en módulos, con ficha de cliente', (select count(*) from a where regimen = 'objetiva' and party_id is not null)),
  (7, 'el despacho · en directa, cliente activo', (select count(*) from a where regimen <> 'objetiva' and activo)),
  (8, 'el despacho · en módulos, cliente activo', (select count(*) from a where regimen = 'objetiva' and activo)),
  (9, 'el despacho · en directa, con domicilio en Madrid', (select count(*) from a where regimen <> 'objetiva' and madrid)),
  (10, 'el despacho · en directa, con algún 130 de 2026 presentado', (select count(*) from a join m on m.company_id = a.id and m.modelo = '130' where regimen <> 'objetiva')),
  (11, 'el despacho · en módulos, con algún 131 de 2026 presentado', (select count(*) from a join m on m.company_id = a.id and m.modelo = '131' where regimen = 'objetiva')),
  (12, 'el despacho · en directa, activos y sin la marca de Renta de ERP10', (select count(*) from a where regimen <> 'objetiva' and activo and not renta))
) t(o, clave, valor) order by o;
