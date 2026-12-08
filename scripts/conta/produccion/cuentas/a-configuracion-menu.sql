-- scripts/conta/produccion/cuentas/a-configuracion-menu.sql
--
-- E6 · Configuración › Datos e imagen del despacho (0100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0100 añade diez columnas a accounts (nulas o con valor por defecto) y dos funciones nuevas: no cambia ninguna fila.
-- La 0101 pone QBO INTEGRITY S.L. como empresa del despacho de «Asesoría QBO», solo si está vacía: se mide aparte (3).
-- Se mide que las cuentas no se mueven: cuántas hay y, de cada una, si tiene nombre, razón social, NIF, correo, teléfono,
-- logotipo y dirección (sí/no; ningún dato). Corte fijo: las cuentas creadas antes del 08/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'todas · cuentas' clave, count(*)::text valor from public.accounts where created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 2, 'cuenta ' || a.id || ' · nombre/razón/NIF/correo/teléfono/logo/dirección',
         concat_ws('/', (a.name is not null)::int, (a.legal_name is not null)::int, (a.cif is not null)::int, (a.billing_email is not null)::int,
                   (a.billing_phone is not null)::int, (a.logo_url is not null)::int, (a.despacho_direccion is not null)::int)
    from public.accounts a where a.created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  -- quieta: una sola fila, por su id; solo la cambian esta tanda (0101) o el administrador de QBO en la pantalla.
  -- Antes de la 0100 la columna no existe: va dentro de query_to_xml, que solo se analiza si se llama.
  select 3, 'Asesoría QBO · empresa del despacho',
         case when not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'accounts' and column_name = 'despacho_empresa_id') then 'sin columna'
              else (xpath('/row/v/text()', query_to_xml('select coalesce((select coalesce(despacho_empresa_id::text, ''vacía'') from public.accounts where id = ''f4e8032d-510a-4e57-914c-4b67732d8655''), ''no está'') v', false, true, '')))[1]::text end
) t order by o, clave;
