-- supabase/migrations/20261212T1808_crm07_productos_bitrix.sql
--
-- CRM07 · El origen de cada cobro suelto, leído de las negociaciones de Bitrix24 sin adivinar (proyecto «CRM y Renta»,
-- punto 12 del arranque, Julio 12/12/2026). En las negociaciones de pago el importe sale siempre de sus LÍNEAS DE
-- PRODUCTO del catálogo, y el servicio que se cobra solo está ahí. SOLO SE LEE Bitrix24: la función
-- conta-crm-bitrix-copia lee las líneas (crm.item.productrow.list) y la definición de los campos de cada tipo
-- (crm.<tipo>.fields, crm.item.fields), y las guarda aquí.
--
--   conta_crm_bitrix_guardar_dato(cuenta, tipo, filas) (servidor): guarda en el crudo lo que no es una ficha
--     («campos»: la definición de los campos de cada tipo; «productos»: las líneas de cada negociación). No se
--     proyecta al núcleo: se marca ya proyectado, para que no cuente como pendiente ni frene la copia.
--   conta_crm_bitrix_productos_pendientes(cuenta, max) (servidor): las negociaciones copiadas cuyas líneas no se han
--     leído desde su último cambio (la huella de la negociación). Así la carga de las que ya había y los cambios
--     van por el mismo camino.
--   _conta_crm_bitrix_enlaces(cuenta, tipo, datos): los campos de enlace (tipo crm) de una fila → a qué ficha copiada
--     apuntan, con la etiqueta del campo. Sirve a cualquier despacho: no nombra ningún campo de QBO.
--   conta_crm_bitrix_cobro_origen(cuenta, desde) (quien es de la cuenta, o el servidor): una fila por negociación con
--     su referencia corta (el número de la negociación), servicio (productos del catálogo), importe, cliente
--     (contacto, empresa, prospecto y fichas enlazadas), embudo y etapa. Es lo que lee «Facturar el mes» para casar
--     un cobro con su negociación.
--
-- Solo añade funciones. No cambia nada que exista. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261212T1808_crm07_productos_bitrix.down.sql

create or replace function public.conta_crm_bitrix_guardar_dato(p_cuenta uuid, p_tipo text, p_filas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_nuevas int := 0; v_cambiadas int := 0; v_total int;
begin
  if p_tipo not in ('campos', 'productos') then raise exception 'p_tipo: campos o productos.' using errcode = '22023'; end if;
  if jsonb_typeof(p_filas) <> 'array' then raise exception 'p_filas: una lista.' using errcode = '22023'; end if;
  v_total := jsonb_array_length(p_filas);
  with f as (
    select x ->> 'id' as id, coalesce(x -> 'n', '{}') as n, coalesce(x -> 'datos', '{}') as datos,
           md5(coalesce(x -> 'n', '{}')::text || coalesce(x -> 'datos', '{}')::text) as huella
      from jsonb_array_elements(p_filas) x
     where nullif(x ->> 'id', '') is not null
  ), ins as (
    insert into public.conta_crm_bitrix_crudo as c (account_id, tipo, bitrix_id, n, datos, huella, proyectado_huella)
    select p_cuenta, p_tipo, f.id, f.n, f.datos, f.huella, f.huella from f
    on conflict (account_id, tipo, bitrix_id) do update
       set n = excluded.n, datos = excluded.datos, huella = excluded.huella, proyectado_huella = excluded.huella, leido_at = now()
     where c.huella is distinct from excluded.huella
    returning (xmax = 0) as nueva
  )
  select count(*) filter (where nueva), count(*) filter (where not nueva) into v_nuevas, v_cambiadas from ins;
  return jsonb_build_object('nuevas', v_nuevas, 'cambiadas', v_cambiadas, 'iguales', v_total - v_nuevas - v_cambiadas);
end $$;

create or replace function public.conta_crm_bitrix_productos_pendientes(p_cuenta uuid, p_max int default 50)
returns table (id text, huella text) language sql stable security definer set search_path = public as $$
  select d.bitrix_id, d.huella
    from public.conta_crm_bitrix_crudo d
    left join public.conta_crm_bitrix_crudo p
      on p.account_id = d.account_id and p.tipo = 'productos' and p.bitrix_id = 'deal:' || d.bitrix_id
   where d.account_id = p_cuenta and d.tipo = 'deal' and d.borrado_bitrix_at is null
     and (p.bitrix_id is null or p.n ->> 'huella_ficha' is distinct from d.huella)
   order by d.modificado_bitrix desc nulls last, d.bitrix_id
   limit least(greatest(coalesce(p_max, 50), 1), 50)
$$;

-- Los campos de enlace de una fila. Valor «123» si el campo apunta a un solo tipo; «L_123», «C_123», «CO_123»,
-- «D_123» o «T<hex>_123» (proceso inteligente, su entityTypeId en hexadecimal) si apunta a varios.
create or replace function public._conta_crm_bitrix_enlaces(p_cuenta uuid, p_tipo text, p_datos jsonb)
returns jsonb language sql stable security definer set search_path = public as $$
  with campos as (
    select k as codigo, v ->> 'etiqueta' as etiqueta, array(select jsonb_array_elements_text(coalesce(v -> 'enlaza', '[]'))) as enlaza
      from public.conta_crm_bitrix_crudo c, jsonb_each(c.datos) e(k, v)
     where c.account_id = p_cuenta and c.tipo = 'campos' and c.bitrix_id = p_tipo and v ->> 'tipo' = 'crm'
  ), valores as (
    select campos.codigo, campos.etiqueta, campos.enlaza, trim(val) as val
      from campos,
           lateral (select jsonb_array_elements_text(case jsonb_typeof(p_datos -> campos.codigo) when 'array' then p_datos -> campos.codigo
                                                       else jsonb_build_array(p_datos ->> campos.codigo) end) as val) x
     where p_datos ? campos.codigo
  ), resueltos as (
    select codigo, etiqueta,
           case when val ~ '^[0-9]+$' and cardinality(enlaza) = 1 then enlaza[1]
                when val ~ '^L_[0-9]+$' then 'lead' when val ~ '^C_[0-9]+$' then 'contact'
                when val ~ '^CO_[0-9]+$' then 'company' when val ~ '^D_[0-9]+$' then 'deal'
                when val ~* '^T[0-9a-f]+_[0-9]+$' then 't' || ('x' || lpad(substring(val from '^[Tt]([0-9a-fA-F]+)_'), 8, '0'))::bit(32)::int
           end as tipo,
           substring(val from '([0-9]+)$') as bitrix_id
      from valores where val ~ '[0-9]$'
  )
  select coalesce(jsonb_agg(jsonb_build_object('campo', r.codigo, 'etiqueta', r.etiqueta, 'tipo', r.tipo, 'bitrix_id', r.bitrix_id,
                                               'registro_id', g.id) order by r.codigo, r.bitrix_id), '[]'::jsonb)
    from resueltos r
    left join public.conta_crm_registro g
      on g.account_id = p_cuenta and g.externo_crm = 'bitrix24' and g.externo_id = r.tipo || ':' || r.bitrix_id
   where r.tipo is not null
$$;

create or replace function public.conta_crm_bitrix_cobro_origen(p_cuenta uuid, p_desde timestamptz default null)
returns table (
  registro_id uuid, referencia text, titulo text, embudo text, etapa text, cierre text, importe numeric, moneda text,
  servicio text, productos jsonb, lineas_al_dia boolean,
  contacto_id uuid, empresa_id uuid, prospecto_id uuid, enlaces jsonb,
  creado_at timestamptz, modificado_bitrix timestamptz, url text
) language plpgsql stable security definer set search_path = public as $$
begin
  -- Un usuario (rol authenticated) solo su cuenta. El servidor (service_role) o una conexión directa de la base, cualquiera.
  if coalesce(auth.role(), '') not in ('service_role', '') and not (p_cuenta = any ((select public.current_user_account_ids())::uuid[])) then
    raise exception 'No es tu cuenta.' using errcode = '42501';
  end if;
  return query
  select r.id, d.bitrix_id, r.titulo, e.nombre, s.nombre, s.cierre,
         nullif(d.datos ->> 'OPPORTUNITY', '')::numeric, d.datos ->> 'CURRENCY_ID',
         (select string_agg(coalesce(nullif(l ->> 'nombre', ''), 'Sin nombre'), ' + ' order by (l ->> 'orden')::numeric, l ->> 'id')
            from jsonb_array_elements(p.datos -> 'lineas') l),
         coalesce(p.datos -> 'lineas', '[]'::jsonb),
         p.bitrix_id is not null and p.n ->> 'huella_ficha' = d.huella,
         (select g.id from public.conta_crm_registro g where g.account_id = p_cuenta and g.externo_crm = 'bitrix24'
             and g.externo_id = 'contact:' || nullif(nullif(d.datos ->> 'CONTACT_ID', ''), '0')),
         (select g.id from public.conta_crm_registro g where g.account_id = p_cuenta and g.externo_crm = 'bitrix24'
             and g.externo_id = 'company:' || nullif(nullif(d.datos ->> 'COMPANY_ID', ''), '0')),
         (select g.id from public.conta_crm_registro g where g.account_id = p_cuenta and g.externo_crm = 'bitrix24'
             and g.externo_id = 'lead:' || nullif(nullif(d.datos ->> 'LEAD_ID', ''), '0')),
         public._conta_crm_bitrix_enlaces(p_cuenta, 'deal', d.datos),
         r.creado_at, d.modificado_bitrix, r.externo_url
    from public.conta_crm_bitrix_crudo d
    join public.conta_crm_registro r on r.account_id = d.account_id and r.externo_crm = 'bitrix24' and r.externo_id = 'deal:' || d.bitrix_id
    left join public.conta_crm_embudo e on e.id = r.embudo_id
    left join public.conta_crm_paso s on s.id = r.paso_id
    left join public.conta_crm_bitrix_crudo p on p.account_id = d.account_id and p.tipo = 'productos' and p.bitrix_id = 'deal:' || d.bitrix_id
   where d.account_id = p_cuenta and d.tipo = 'deal' and d.borrado_bitrix_at is null
     and (p_desde is null or d.modificado_bitrix >= p_desde)
   order by d.modificado_bitrix desc nulls last, d.bitrix_id;
end $$;

comment on function public.conta_crm_bitrix_cobro_origen(uuid, timestamptz) is
  'CRM07 · Una fila por negociación copiada de Bitrix24: referencia (número), servicio (líneas de producto), importe, cliente, embudo y etapa. Para casar cobros.';

revoke all on function public.conta_crm_bitrix_guardar_dato(uuid, text, jsonb), public.conta_crm_bitrix_productos_pendientes(uuid, int),
  public._conta_crm_bitrix_enlaces(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.conta_crm_bitrix_guardar_dato(uuid, text, jsonb), public.conta_crm_bitrix_productos_pendientes(uuid, int),
  public._conta_crm_bitrix_enlaces(uuid, text, jsonb) to service_role;
revoke all on function public.conta_crm_bitrix_cobro_origen(uuid, timestamptz) from public, anon;
grant execute on function public.conta_crm_bitrix_cobro_origen(uuid, timestamptz) to authenticated, service_role;
