-- scripts/conta/produccion/cuentas/claude-project-thread-ca48ee-medidas.sql
--
-- PRUEBA DE DÍA DEL ALTA EN BLOQUE · LO MEDIDO (1400 y 1530). SOLO LEE. Solo números: el registro los enseña por su posición.
--   1 parada (0/1) · 2 motivo (0 ninguno, 1 sin vara, 2 lento, 3 conexiones, 4 cierres, 5 ERP10 o la base)
--   al final, por autónomo: siete estados y, por cada causa, saltados y fallos
--   y, por cada medida, seis: hora de Madrid (HHMM), media de los usuarios en microsegundos (-1 sin dato), conexiones, esperando, procesados, fallos.
select clave, valor from (
  -- quieta: una sola fila, que solo cambia si la prueba se para
  select 0 n, 1 o, 'prueba · parada' clave, (parada_en is not null)::int::text valor from public.conta_alta_bloque_prueba_dia
  union all
  -- quieta: una sola fila, que solo cambia si la prueba se para
  select 0, 2, 'prueba · motivo', (case when parada_motivo is null then 0 when parada_motivo like 'sin medida%' then 1 when parada_motivo like 'Sumied%' then 2
           when parada_motivo like 'demasiadas%' then 3 when parada_motivo like 'consultas%' then 4 else 5 end)::text from public.conta_alta_bloque_prueba_dia
  union all
  select m.n::bigint, x.o, 'medida ' || lpad(m.n::text, 2, '0') || ' · ' || x.que, x.v
    from (select row_number() over (order by en)::int n, * from public.conta_alta_bloque_prueba_medida where en < timestamptz '2026-12-24 00:00:00+01') m
    cross join lateral (values (1, 'hora', to_char(m.en at time zone 'Europe/Madrid', 'HH24MI')), (2, 'usuarios', coalesce(round(m.media_ms * 1000)::bigint, -1)::text),
      (3, 'conexiones', m.conexiones::text), (4, 'esperando', m.esperando_cierre::text), (5, 'procesados', m.procesados::text), (6, 'fallos', m.fallos_erp10_o_base::text)) x(o, que, v)
  union all
  -- quieta: entre el antes y el después de un ensayo pasan segundos; si la subida está en marcha puede moverse alguno
  select 9999999, e.o, 'autónomos · ' || e.estado, (select count(*) from public.conta_alta_bloque_item i where i.estado = e.estado)::text
    from (values (1, 'pendiente'), (2, 'en_curso'), (3, 'en_prueba'), (4, 'saltado'), (5, 'fallo'), (6, 'en_salida'), (7, 'anulado')) e(o, estado)
  union all
  -- quieta: lo mismo; saltados (o par) y fallos (o impar) por causa, de un catálogo cerrado
  select 9999999, 10 + c.o * 2 + e.x, e.estado || ' · ' || c.patron,
         (select count(*) from public.conta_alta_bloque_item i where i.estado = e.estado and coalesce(i.causa, '-') ~ ('^(' || c.patron || ')$'))::text
    from (values (0, 'ya_en_sumied'), (1, 'nif_en_cuenta'), (2, 'modulos'), (3, 'territorio'), (4, 'modalidad_600k'), (5, 'cambio_desde_ok'), (6, 'propuesta_tipo_contabilidad'),
      (7, 'propuesta_sin_cif'), (8, 'propuesta_sin_nombre'), (9, 'propuesta_nif_distinto'), (10, 'propuesta_sin_actividad'), (11, 'propuesta_tipo_actividad'), (12, 'propuesta_iae'),
      (13, 'propuesta_otro'), (14, 'erp10_.*|cortada|base_caida'), (15, 'alta_.*'), (16, 'traer_.*'), (17, '-')) c(o, patron)
    cross join (values (0, 'saltado'), (1, 'fallo')) e(x, estado)
  union all
  -- quieta: lo mismo; por causa pasajera, fallos (o impar) y pendientes (o par)
  select 9999999, 60 + c.o * 2 + e.x, e.estado || ' · ' || c.causa, (select count(*) from public.conta_alta_bloque_item i where i.estado = e.estado and i.causa = c.causa)::text
    from (values (0, 'erp10_tarde'), (1, 'erp10_5xx'), (2, 'erp10_claves'), (3, 'erp10_repetidas'), (4, 'erp10_no_existe'), (5, 'cortada'), (6, 'base_caida')) c(o, causa)
    cross join (values (0, 'pendiente'), (1, 'fallo')) e(x, estado)
  union all
  -- quieta: entre el antes y el después de un ensayo pasan segundos; si la subida está en marcha puede moverse alguno
  select 99999999, x.o, x.que, x.v::text from (
    select 1, 'lotes en marcha', (select count(*) from public.conta_alta_bloque where estado in ('esperando', 'en_marcha'))
    union all select 2, 'lotes frenados', (select count(*) from public.conta_alta_bloque where estado = 'frenado')
    union all select 3, 'fallos con empresa ya creada', (select count(*) from public.conta_alta_bloque_item where estado = 'fallo' and company_id is not null)
    union all select 4, 'fallos · menos movimientos', (select coalesce(min(movimientos), -1) from public.conta_alta_bloque_item where estado = 'fallo')
    union all select 5, 'fallos · más movimientos', (select coalesce(max(movimientos), -1) from public.conta_alta_bloque_item where estado = 'fallo')
    union all select 6, 'por subir · menos movimientos', (select coalesce(min(movimientos), -1) from public.conta_alta_bloque_item where estado in ('pendiente', 'en_curso'))
    union all select 7, 'subidos · más movimientos', (select coalesce(max(movimientos), -1) from public.conta_alta_bloque_item where estado = 'en_prueba')
    union all select 8, 'semáforo · autónomos', (select count(*) from public.conta_semaforo_autonomo where quitado_en is null)
    union all select 9, 'semáforo · de tipo 1, sin error de lectura y nunca en un lote', (select count(*) from public.conta_semaforo_autonomo s where s.quitado_en is null and s.tipo_contabilidad = 1
      and s.error is null and not exists (select 1 from public.conta_alta_bloque_item i where i.account_id = s.account_id and i.codigo = s.codigo))
    union all select 10, 'de esos, sin empresa en Sumied', (select count(*) from public.conta_semaforo_autonomo s where s.quitado_en is null and s.tipo_contabilidad = 1
      and s.error is null and not exists (select 1 from public.conta_alta_bloque_item i where i.account_id = s.account_id and i.codigo = s.codigo)
      and public._conta_alta_bloque_empresa_de(s.account_id, s.codigo) is null)
    union all select 11, 'semáforo · los demás, nunca en un lote', (select count(*) from public.conta_semaforo_autonomo s where s.quitado_en is null and (s.tipo_contabilidad is distinct from 1 or s.error is not null)
      and not exists (select 1 from public.conta_alta_bloque_item i where i.account_id = s.account_id and i.codigo = s.codigo))
    union all select 12, 'minutos desde el último movimiento', (select floor(extract(epoch from now() - max(actualizado_en)) / 60)::bigint from public.conta_alta_bloque_item)
  ) x(o, que, v)
  union all
  -- quieta: el semáforo solo cambia si una persona lee, añade o quita; solo recuentos
  select 999999999, x.o, x.que, x.v::text from (
    with s as (
      select s.*, public._conta_alta_bloque_empresa_de(s.account_id, s.codigo) is not null ya,
             exists (select 1 from public.conta_alta_bloque_item i where i.account_id = s.account_id and i.codigo = s.codigo) lote
        from public.conta_semaforo_autonomo s where s.quitado_en is null
    ), f as (select * from s where not lote), d as (
      select d.codigo, d.account_id, d.company_id, (d.erp10_falta_desde is not null) fuera,
             coalesce(case when d.erp10 ->> 'baja' ~ '^\d{4}-\d{2}-\d{2}$' then (d.erp10 ->> 'baja')::date <= current_date end, false) baja,
             coalesce(case when c.id is not null then c.entity_kind = 'company'
               else upper(regexp_replace(coalesce(d.erp10 ->> 'nif', p.tax_id, ''), '[\s.\-]', '', 'g')) ~ '^[ABCDEFGHJNPQRSUVW][0-9]{7}[0-9A-J]$' end, false) sociedad
        from public.conta_despacho_empresa d left join public.company c on c.id = d.company_id left join public.party p on p.id = d.party_id
       where d.codigo is not null
    )
    select 1, 'fuera · nunca leídos, sin error', (select count(*) from f where leido_en is null and error is null)
    union all select 2, 'fuera · nunca leídos, ERP10 da (500): sin libros', (select count(*) from f where leido_en is null and error ~ '\(500\)')
    union all select 3, 'fuera · otro error de lectura', (select count(*) from f where error is not null and not (leido_en is null and error ~ '\(500\)'))
    union all select 4, 'fuera · leídos, por módulos', (select count(*) from f where leido_en is not null and error is null and tipo_contabilidad = 2)
    union all select 5, 'fuera · leídos, sin tipo u otro', (select count(*) from f where leido_en is not null and error is null and tipo_contabilidad is distinct from 1 and tipo_contabilidad is distinct from 2)
    union all select 6, 'fuera · directa, ya en Sumied', (select count(*) from f where leido_en is not null and error is null and tipo_contabilidad = 1 and ya)
    union all select 7, 'fuera · directa, sin empresa en Sumied', (select count(*) from f where leido_en is not null and error is null and tipo_contabilidad = 1 and not ya)
    union all select 8, 'en lote', (select count(*) from s where lote)
    union all select 9, 'lista · autónomos activos', (select count(*) from d where not fuera and not baja and not sociedad)
    union all select 10, 'lista · autónomos activos que no están en el semáforo', (select count(*) from d where not fuera and not baja and not sociedad
      and not exists (select 1 from s where s.account_id = d.account_id and s.codigo = d.codigo))
    union all select 11, 'lista · sociedades activas', (select count(*) from d where not fuera and not baja and sociedad)
    union all select 12, 'lista · sociedades activas con empresa en Sumied', (select count(*) from d where not fuera and not baja and sociedad and company_id is not null)
    union all select 13, 'lista · de baja', (select count(*) from d where not fuera and baja)
    union all select 14, 'lista · ya no salen de ERP10', (select count(*) from d where fuera)
  ) x(o, que, v)
  union all
  -- quieta: el semáforo solo cambia si una persona lee, añade, marca o quita; solo recuentos
  select 9999999999, x.o, x.que, x.v::text from (
    with f as (
      select s.*, public._conta_alta_bloque_empresa_de(s.account_id, s.codigo) is not null ya from public.conta_semaforo_autonomo s
       where s.quitado_en is null and not exists (select 1 from public.conta_alta_bloque_item i where i.account_id = s.account_id and i.codigo = s.codigo)
    ), g as (select * from f where leido_en is not null and error is null and tipo_contabilidad = 1 and not ya),
    e as (
      select g.id, c.clave, c.hecho, m.valor marca, m.marcado_en, coalesce((g.lectura #>> array['evidencias', c.clave, 'n'])::int, 0) > 0 prueba,
             coalesce(g.lectura #>> array['evidencias', c.clave, 'solo_proveedor'], '') = 'true' solo_prov,
             c.clave in ('existencias', 'bienes_usados') and exists (select 1 from jsonb_array_elements(coalesce(g.lectura -> 'actividades', '[]')) a where btrim(a ->> 'epigrafe') ~ '^6[1-6]') pista,
             coalesce(g.lectura -> 'ejercicios', '[]') @> '[2025, 2026]' dos_anios
        from g cross join (values ('recargo', true), ('caja', false), ('prorrata', true), ('trabajadores', true), ('existencias', true), ('alquiler_paga', true), ('profesionales_paga', true),
          ('ue_compras', true), ('ue_ventas', false), ('bienes_usados', false), ('agricola', false), ('venta_distancia', false), ('alquiler_cobra', false)) c(clave, hecho)
        left join public.conta_semaforo_marca m on m.account_id = g.account_id and m.codigo = g.codigo and m.situacion = c.clave
    ), c as (
      select e.*, case when clave = 'caja' and prueba and solo_prov and marca is distinct from 'si' then 'verde'
          when prueba or marca = 'si' then case when hecho then 'verde' else 'rojo' end
          when marca = 'no' then case when marcado_en < now() - interval '365 days' then 'ambar' else 'verde' end
          when pista then 'ambar_comercio' when dos_anios then 'verde' else 'ambar_anio' end color from e
    ), v as (
      select g.id, g.leido_en < now() - interval '30 days' vieja, bool_or(color = 'rojo') rojo, bool_or(color = 'ambar_comercio') comercio, bool_or(color in ('ambar', 'ambar_anio')) anio
        from g join c on c.id = g.id group by g.id, g.leido_en
    ), h as (
      select d.erp10 ->> 'obligaciones' obl, d.erp10 ->> 'facturacion' fac from f
        left join public.conta_despacho_empresa d on d.account_id = f.account_id and regexp_replace(d.codigo, '^0+', '') = f.codigo
       where f.leido_en is null and f.error ~ '\(500\)'
    )
    select 1, 'directa · en total', (select count(*) from v)
    union all select 2, 'directa · pueden pasar ya', (select count(*) from v where not rojo and not comercio and not anio and not vieja)
    union all select 3, 'directa · usan algo que Sumied no hace', (select count(*) from v where rojo)
    union all select 4, 'directa · solo falta confirmar, por ser comercio', (select count(*) from v where not rojo and comercio and not anio)
    union all select 5, 'directa · falta confirmar, sin los dos años leídos', (select count(*) from v where not rojo and anio)
    union all select 6, 'directa · leídos hace más de 30 días', (select count(*) from v where vieja)
    union all select 7, 'rojo · caja', (select count(*) from c where color = 'rojo' and clave = 'caja')
    union all select 8, 'rojo · ventas UE', (select count(*) from c where color = 'rojo' and clave = 'ue_ventas')
    union all select 9, 'rojo · bienes usados', (select count(*) from c where color = 'rojo' and clave = 'bienes_usados')
    union all select 10, 'rojo · agrícola', (select count(*) from c where color = 'rojo' and clave = 'agricola')
    union all select 11, 'rojo · venta a distancia', (select count(*) from c where color = 'rojo' and clave = 'venta_distancia')
    union all select 12, 'rojo · alquila un local', (select count(*) from c where color = 'rojo' and clave = 'alquiler_cobra')
    union all select 13, 'sin abrir · en total', (select count(*) from h)
    union all select 14, 'sin abrir · ni obligaciones ni facturación', (select count(*) from h where obl = 'false' and fac = 'false')
    union all select 15, 'sin abrir · con obligaciones y facturación', (select count(*) from h where obl = 'true' and fac = 'true')
    union all select 16, 'sin abrir · solo obligaciones', (select count(*) from h where obl = 'true' and fac is distinct from 'true')
    union all select 17, 'sin abrir · solo facturación', (select count(*) from h where fac = 'true' and obl is distinct from 'true')
    union all select 18, 'sin abrir · sin dato', (select count(*) from h where obl is null and fac is null)
  ) x(o, que, v)
  union all
  -- quieta: los saltados por territorio, con el código postal de cada fuente; solo recuentos
  select 99999999999, x.o, x.que, x.v::text from (
    with t as (
      select distinct on (i.account_id, i.codigo) i.account_id, i.codigo, d.party_id, d.erp10, public.party_nif(coalesce(s.nif, d.erp10 ->> 'nif', p.tax_id)) nif
        from public.conta_alta_bloque_item i
        left join public.conta_semaforo_autonomo s on s.account_id = i.account_id and s.codigo = i.codigo
        left join public.conta_despacho_empresa d on d.account_id = i.account_id and regexp_replace(d.codigo, '^0+', '') = i.codigo
        left join public.party p on p.id = d.party_id
       where i.estado = 'saltado' and i.causa = 'territorio' order by i.account_id, i.codigo
    ), q as (  -- las fichas de cliente con su mismo NIF o enlazadas
      select t.codigo, t.account_id, p.id party_id from t join public.party p on p.account_id = t.account_id and (p.id = t.party_id or (t.nif is not null and p.tax_id = t.nif))
    ), f as (
      select q.codigo, 'ficha' fuente, btrim(c.fiscal_postal_code) cp from q join public.customer_fiscal c on c.party_id = q.party_id
      union all select t.codigo, 'cegid', btrim(k.codigo_postal) from t join public.conta_cegid_cliente k on k.account_id = t.account_id and t.nif is not null and public.party_nif(k.nif) = t.nif
      union all select q.codigo, 'factura', btrim(i.customer ->> 'cp') from q join public.customer_invoice i on i.party_id = q.party_id and i.status = 'emitida'
      union all select q.codigo, 'bitrix', btrim(coalesce(nullif(g.ficha ->> 'cp', ''), public.conta_direccion_partir(g.ficha ->> 'calle', null) ->> 'cp'))
        from q join public.conta_gestoria_cliente g on g.party_id = q.party_id and g.account_id = q.account_id
    ), z as (
      select distinct codigo, fuente, case when left(cp, 2) in ('35', '38') then 'canarias' when left(cp, 2) in ('51', '52') then 'ceuta_melilla'
             when left(cp, 2) in ('01', '20', '31', '48') then 'foral' else 'peninsula' end terr
        from f where cp ~ '^\d{5}$' and left(cp, 2) between '01' and '52'
    ), r as (
      select t.codigo, t.nif is not null con_nif, t.party_id is not null con_ficha, nullif(btrim(t.erp10 ->> 'provincia'), '') prov, nullif(btrim(t.erp10 ->> 'poblacion'), '') pob,
             (select count(distinct z.terr) from z where z.codigo = t.codigo) nt, (select min(z.terr) from z where z.codigo = t.codigo) terr, (select count(distinct z.fuente) from z where z.codigo = t.codigo) nf
        from t
    )
    select 1, 'territorio · en total', (select count(*) from r)
    union all select 2, 'propuesta · península y Baleares', (select count(*) from r where nt = 1 and terr = 'peninsula')
    union all select 3, 'propuesta · Canarias', (select count(*) from r where nt = 1 and terr = 'canarias')
    union all select 4, 'propuesta · Ceuta o Melilla', (select count(*) from r where nt = 1 and terr = 'ceuta_melilla')
    union all select 5, 'propuesta · foral', (select count(*) from r where nt = 1 and terr = 'foral')
    union all select 6, 'las fuentes no coinciden', (select count(*) from r where nt > 1)
    union all select 7, 'sin código postal en ninguna', (select count(*) from r where nt = 0)
    union all select 8, 'península con dos fuentes o más', (select count(*) from r where nt = 1 and terr = 'peninsula' and nf > 1)
    union all select 9, 'con código postal en la ficha', (select count(distinct codigo) from z where fuente = 'ficha')
    union all select 10, 'con código postal en Cegid', (select count(distinct codigo) from z where fuente = 'cegid')
    union all select 11, 'con código postal en facturas', (select count(distinct codigo) from z where fuente = 'factura')
    union all select 12, 'con código postal en Bitrix', (select count(distinct codigo) from z where fuente = 'bitrix')
    union all select 13, 'sin nada · sin NIF', (select count(*) from r where nt = 0 and not con_nif)
    union all select 14, 'sin nada · con población o provincia en la lista de ERP10', (select count(*) from r where nt = 0 and (prov is not null or pob is not null))
    union all select 15, 'sin nada · con cliente en GoCardless por NIF o ficha', (select count(*) from t join r on r.codigo = t.codigo where r.nt = 0 and exists (select 1 from public.conta_gc_cliente g
        where g.account_id = t.account_id and (public.party_nif(g.nif) = t.nif or g.party_id = t.party_id)))
    union all select 16, 'con ficha enlazada', (select count(*) from r where con_ficha)
  ) x(o, que, v)
) t order by n, o;
