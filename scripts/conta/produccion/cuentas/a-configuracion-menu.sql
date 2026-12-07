-- scripts/conta/produccion/cuentas/a-configuracion-menu.sql
--
-- E6 · Configuración › Datos e imagen del despacho (0100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0100 añade ocho columnas a accounts (nulas o con valor por defecto) y dos funciones nuevas: no cambia ninguna fila.
-- Se mide que las cuentas no se mueven: cuántas hay y, de cada una, si tiene nombre, razón social, NIF, correo, teléfono,
-- logotipo y dirección (sí/no; ningún dato). Corte fijo: las cuentas creadas antes del 08/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'todas · cuentas' clave, count(*)::text valor from public.accounts where created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 2, 'cuenta ' || a.id || ' · nombre/razón/NIF/correo/teléfono/logo/dirección',
         concat_ws('/', (a.name is not null)::int, (a.legal_name is not null)::int, (a.cif is not null)::int, (a.billing_email is not null)::int,
                   (a.billing_phone is not null)::int, (a.logo_url is not null)::int, (a.despacho_direccion is not null)::int)
    from public.accounts a where a.created_at < timestamptz '2026-12-08 00:00:00+01'
) t order by o, clave;
