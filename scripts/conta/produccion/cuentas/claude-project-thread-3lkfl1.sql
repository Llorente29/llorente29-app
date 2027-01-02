-- scripts/conta/produccion/cuentas/claude-project-thread-3lkfl1.sql
--
-- REC2 y REC3 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda no cambia ninguna fila: todo tiene que salir igual. Mide la regla de Julio (02/01): cada cliente activo con cuota
-- tiene empresa en Sumied, carpeta en lectura y Cegid. Solo números. Solo los despachos con su Drive conectado. Con corte fijo, el 02/01/2027 a las 09:00 UTC, y para las carpetas a las 11:30: se siguen poniendo según llegan documentos.
with a as materialized ( -- quieta: solo cambia cuando un cliente empieza o deja de pagar, o una persona da de alta su empresa, pone su carpeta o enciende su subida a Cegid
  select p.id, t.solo_renta, e.id as empresa,
         exists (select 1 from public.conta_drive_carpeta k where k.company_id = e.id and k.activa and k.creada_at < timestamptz '2027-01-02 11:30:00+00') as carpeta,
         exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = e.id and z.encendida and not coalesce(z.es_pruebas, false)) as cegid,
         exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = e.id) as cegid_puesto,
         exists (select 1 from public.conta_despacho_empresa d where d.account_id = t.account_id and d.party_id = p.id and d.company_id is null and d.origen = 'erp10') as en_cegid_sin_traer,
         exists (select 1 from public.conta_drive_cliente h where h.account_id = t.account_id and h.party_id = p.id and h.activa and h.creada_at < timestamptz '2027-01-02 11:30:00+00') as tiene_carpeta
    from public.conta_crm_cliente_estado t
    join public.conta_drive_conexion x on x.account_id = t.account_id and x.estado = 'conectada'
    join public.party p on p.id = t.party_id and p.archived_at is null and p.created_at < timestamptz '2027-01-02 09:00:00+00'
    left join lateral (select c.id from public.conta_despacho_empresa d join public.company c on c.id = d.company_id and c.is_active where d.account_id = t.account_id and d.party_id = p.id
                        order by c.account_id = t.account_id desc, c.id limit 1) e on true
   where t.estado = 'activo')
select clave, valor::text from (
  select 1 o, 'clientes activos con cuota' clave, count(*) valor from a
  union all select 2, 'lo tienen todo', count(*) from a where empresa is not null and carpeta and cegid
  union all select 3, 'sin empresa en Sumied', count(*) from a where empresa is null
  union all select 4, 'sin empresa en Sumied y sí en Cegid', count(*) from a where empresa is null and en_cegid_sin_traer
  union all select 5, 'con empresa, sin carpeta en lectura', count(*) from a where empresa is not null and not carpeta
  union all select 6, 'con empresa, sin carpeta en lectura, y su carpeta existe', count(*) from a where empresa is not null and not carpeta and tiene_carpeta
  union all select 7, 'con empresa, sin la subida a Cegid encendida', count(*) from a where empresa is not null and not cegid
  union all select 8, 'con empresa, con Cegid puesto y apagado', count(*) from a where empresa is not null and not cegid and cegid_puesto
  union all select 9, 'sin carpeta de cliente en Drive', count(*) from a where not tiene_carpeta and not carpeta
  union all select 10, 'marcados como solo renta', count(*) from a where solo_renta
  union all select 11, 'solo renta a los que les falta algo', count(*) from a where solo_renta and not (empresa is not null and carpeta and cegid)
  union all select 12, 'tope de empresas que se empiezan a leer solas (-1, sin tope)', coalesce(min(x.leer_solo), -1) from public.conta_drive_conexion x where x.estado = 'conectada' -- quieta: solo lo cambia una persona
  union all select 13, 'apagadas: la subida se enciende sola a todos (1) o solo a los elegidos (0)', coalesce(max((c.subida = 'todos')::int), 0) from public.conta_erp10_traida_libros_cuenta c where c.account_id in (select x.account_id from public.conta_drive_conexion x where x.estado = 'conectada') -- quieta: solo lo cambia una persona
  union all select 14, 'apagadas: elegidas, esperando a que su Cegid cuadre', count(*) from a join public.conta_erp10_salida_empresa z on z.company_id = a.empresa where not a.cegid and z.subida_elegida and z.recibidas_solas_en is null -- quieta: solo cambia cuando una persona elige, enciende o apaga un cliente, o cuando se enciende uno elegido
  union all select 15, 'apagadas: ya se encendió o la apagó una persona', count(*) from a join public.conta_erp10_salida_empresa z on z.company_id = a.empresa where not a.cegid and z.recibidas_solas_en is not null -- quieta: solo cambia cuando una persona elige, enciende o apaga un cliente, o cuando se enciende uno elegido
  union all select 16, 'apagadas: con su código de Cegid puesto', count(*) from a join public.conta_erp10_salida_empresa z on z.company_id = a.empresa where not a.cegid and nullif(btrim(z.codigo_erp10), '') is not null -- quieta: solo cambia cuando una persona elige, enciende o apaga un cliente, o cuando se enciende uno elegido
  -- REC4 · los números de la búsqueda, cuando ya está puesta. Van cambiando mientras mira. Sin la función, nada.
  union all
  select 100 + (xpath('/row/orden/text()', r.x))[1]::text::int, 'REC4 · ' || (xpath('/row/orden/text()', r.x))[1]::text || ' · ' || (xpath('/row/clave/text()', r.x))[1]::text, (xpath('/row/valor/text()', r.x))[1]::text::bigint -- quieta: solo se mueve mientras esa búsqueda está mirando; acabada, no
    from (select unnest(xpath('/table/row', query_to_xml(case when to_regprocedure('public._conta_drive_mirada_numeros(uuid)') is null then 'select 1 where false'
            else 'select n.* from public.conta_drive_mirada m cross join lateral public._conta_drive_mirada_numeros(m.account_id) n' end, false, false, ''))) as x) r
  union all
  select 300 + (xpath('/row/orden/text()', r.x))[1]::text::int, 'REC5 · ' || (xpath('/row/orden/text()', r.x))[1]::text || ' · ' || (xpath('/row/clave/text()', r.x))[1]::text, (xpath('/row/valor/text()', r.x))[1]::text::bigint -- quieta: solo se mueve mientras esa búsqueda está mirando; acabada, no
    from (select unnest(xpath('/table/row', query_to_xml(case when to_regprocedure('public._conta_drive_compartidas_numeros(uuid)') is null then 'select 1 where false'
            else 'select n.* from public.conta_drive_compartida_busca m cross join lateral public._conta_drive_compartidas_numeros(m.account_id) n' end, false, false, ''))) as x) r
) t order by o;
