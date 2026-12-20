-- scripts/conta/despacho/ficha/medir_ficha.sql
--
-- Ficha v4 con datos reales · MEDIR contra la población real (regla 31) antes de arreglar. SOLO LEE: ni una escritura,
-- ni una función que escriba, dentro de `begin transaction read only … rollback`. Solo cifras agregadas: ni un nombre,
-- ni un NIF, ni un id de cliente (T11). Regla 9: todo filtrado por la cuenta que se pase, antes que nada.
--
--   psql "$URL_LECTURA" -v cuenta="'<uuid de la cuenta del despacho>'" -f scripts/conta/despacho/ficha/medir_ficha.sql
--
-- La población: los clientes ACTIVOS de la cuenta (conta_crm_cliente_estado.estado = 'activo' y la ficha sin archivar).
-- Cada medida dice cuántos de ellos tienen el dato y el % sobre el total; la misma vara que lee la ficha, para poder
-- comparar el antes y el después con las mismas cifras (regla 31).
--
-- Las medidas, por el número del encargo:
--   1  avisos: trámites abiertos (fichas de embudo vivas sin paso de cierre) y tareas abiertas;
--   2  «Al mes» (última nota de cargo) distinto de «Contratado» (suscripciones activas de GoCardless);
--   3  «Contratado» con el mismo servicio repetido en varias suscripciones;
--   4  actividad que no viene de la copia de Bitrix24, y notas de la ficha;
--   5  cobros enlazados (recibos, cobros de GoCardless) y facturas (DiezREC por NIF, Sumied por ficha);
--   6  campos fiscales: IVA, retención, forma de cobro, certificado;
--   7  contactos: en Bitrix24 y en otras fuentes (DiezREC, GoCardless, datos fiscales, WhatsApp y correo de la base);
--   8  «Cliente desde»: la suscripción más antigua frente a la primera factura.
\set ON_ERROR_STOP on
begin transaction read only;

with
activos as (
  -- V4 · conta_nif_normal (2330), la misma vara que la app, y solo NIF de 8 o más. Con ella casa el índice de la 0745
  -- (account_id, conta_nif_normal(nif)): la función no se despliega (lleva search_path), así que el índice se usa solo si
  -- se llama por su nombre. Necesita la tanda de la rama aplicada (2330 y 0745).
  select p.id party_id, coalesce(public.conta_nif_normal(p.tax_id), '') nif
    from public.party p
    join public.conta_crm_cliente_estado e on e.party_id = p.id and e.account_id = :cuenta and e.estado = 'activo'
   where p.account_id = :cuenta and p.archived_at is null
),
fuentes as (
  select f.party_id, f.tipo, f.externo_id, f.correo, f.telefono
    from public.conta_crm_fuente f join activos a on a.party_id = f.party_id
   where f.account_id = :cuenta and f.borrado_externo_at is null
),
registros as (
  -- Las fichas de embudo del cliente: las suyas (party_id) y las copiadas de Bitrix24 por «tipo:id» (como la ficha).
  select distinct a.party_id, r.id, r.paso_id, r.archivado_at, r.externo_borrado_at
    from activos a
    join public.conta_crm_registro r on r.account_id = :cuenta
     and (r.party_id = a.party_id or r.externo_id in (select f.tipo || ':' || f.externo_id from fuentes f where f.party_id = a.party_id))
),
tramites as (
  select g.party_id, count(*) n
    from registros g left join public.conta_crm_paso s on s.id = g.paso_id
   where g.archivado_at is null and g.externo_borrado_at is null and s.cierre is null
   group by 1
),
tareas as (
  select x.party_id, count(*) n from (
    select t.party_id, t.id from public.conta_crm_tarea t join activos a on a.party_id = t.party_id
     where t.account_id = :cuenta and t.archivado_at is null and t.hecha_at is null and coalesce(t.estado, '') not in ('hecha', 'cancelada')
    union
    select g.party_id, t.id from public.conta_crm_tarea t join registros g on g.id = t.registro_id
     where t.account_id = :cuenta and t.archivado_at is null and t.hecha_at is null and coalesce(t.estado, '') not in ('hecha', 'cancelada')
  ) x group by 1
),
actividad as (
  select g.party_id,
         count(*) filter (where c.origen = 'copia_bitrix') de_bitrix,
         count(*) filter (where c.origen <> 'copia_bitrix') otra
    from registros g join public.conta_crm_actividad c on c.registro_id = g.id and c.account_id = :cuenta
   group by 1
),
notas as (
  select n.party_id, count(*) n from public.conta_crm_cliente_nota n join activos a on a.party_id = n.party_id
   where n.account_id = :cuenta and n.borrado_at is null group by 1
),
subs as (
  -- Las suscripciones de GoCardless de sus líneas: la vara de «Contratado» (cuotasDe) y de «Cliente desde» (resumenCobros).
  select distinct l.party_id, s.gc_id, s.estado, s.al_mes, s.inicio, coalesce(v.nombre, s.nombre) servicio
    from public.conta_linea l
    join activos a on a.party_id = l.party_id
    join public.conta_gc_suscripcion s on s.account_id = :cuenta and s.gc_id = l.suscripcion_gc_id
    left join public.conta_servicio v on v.id = l.servicio_id
   where l.account_id = :cuenta
),
contratado as (
  select party_id, round(sum(al_mes) * 100)::bigint cent, count(*) filas, count(distinct servicio) servicios, min(inicio) desde
    from subs where estado = 'active' group by 1
),
gc_desde as (select party_id, min(inicio) desde from subs group by 1),
nota as (
  -- La última nota de cargo que cuenta (no cancelada), la vara de «Al mes» (cifraPaga).
  select distinct on (r.party_id) r.party_id, coalesce(r.cobrar_cent, r.total_cent) cent
    from public.conta_recibo r join activos a on a.party_id = r.party_id
   where r.account_id = :cuenta and r.estado <> 'cancelado'
   order by r.party_id, (r.numero is not null) desc, r.mes desc
),
recibos as (
  select r.party_id, count(*) n from public.conta_recibo r join activos a on a.party_id = r.party_id
   where r.account_id = :cuenta group by 1
),
gc_clientes as (
  select distinct c.party_id, c.company_id, c.gc_cliente_id from public.conta_cobro_cliente c join activos a on a.party_id = c.party_id
   where c.account_id = :cuenta and c.gc_cliente_id is not null
  union
  select distinct g.party_id, g.company_id, g.gc_id from public.conta_gc_cliente g join activos a on a.party_id = g.party_id
   where g.account_id = :cuenta
),
gc_cobros as (
  select k.party_id, count(distinct o.gc_id) n
    from gc_clientes k
    join public.conta_gc_mandato m on m.account_id = :cuenta and m.company_id = k.company_id and m.gc_cliente_id = k.gc_cliente_id
    join public.conta_gc_cobro o on o.account_id = :cuenta and o.company_id = k.company_id and o.mandato_gc_id = m.gc_id
   group by 1
),
cegid as (
  select a.party_id, count(*) n,
         min(to_date(f.fecha_cegid::text, 'YYYYMMDD')) filter (where f.fecha_cegid between 19000101 and 21001231) primera,
         bool_or(f.porcentaje_retencion is not null) con_retencion, bool_or(f.iva is not null) con_iva
    from activos a join public.conta_cegid_factura f
      on f.account_id = :cuenta and length(a.nif) >= 8 and public.conta_nif_normal(f.nif) = a.nif
   group by 1
),
sumied as (
  select i.party_id, count(*) n, min(i.issue_date) primera
    from public.customer_invoice i join activos a on a.party_id = i.party_id
   -- C4 (19/12) · Los estados son borrador|emitida|anulada (customer_invoice_status_check): solo cuenta la emitida.
   where i.account_id = :cuenta and i.status = 'emitida' group by 1
),
cegid_cli as (
  select distinct a.party_id, nullif(trim(c.email), '') correo, nullif(trim(c.telefonos), '') telefono
    from activos a join public.conta_cegid_cliente c
      on c.account_id = :cuenta and length(a.nif) >= 8 and public.conta_nif_normal(c.nif) = a.nif
),
fiscal as (
  select f.party_id, f.withholding_rate_id, f.usual_tax_rate_ids, f.payment_method, f.email, f.phone
    from public.customer_fiscal f join activos a on a.party_id = f.party_id where f.account_id = :cuenta
),
forma as (
  select distinct c.party_id from public.conta_cobro_cliente c join activos a on a.party_id = c.party_id
   where c.account_id = :cuenta and c.forma_cobro is not null
),
certificado as (
  select distinct c.party_id from public.conta_cyn_certificado c join activos a on a.party_id = c.party_id
   where c.account_id = :cuenta and c.baja is null
),
conversaciones as (
  select g.party_id, count(*) n from registros g join public.conta_crm_actividad c on c.registro_id = g.id and c.account_id = :cuenta
   where c.tipo in ('wa_entrada', 'wa_salida', 'correo_entrada', 'correo_salida') group by 1
),
filas as (
  select a.party_id,
         coalesce(t.n, 0) tramites, coalesce(k.n, 0) tareas,
         n.cent nota_cent, c.cent contratado_cent, c.filas contratado_filas, c.servicios contratado_servicios,
         coalesce(x.de_bitrix, 0) act_bitrix, coalesce(x.otra, 0) act_otra, coalesce(no.n, 0) notas,
         coalesce(r.n, 0) recibos, coalesce(o.n, 0) gc_cobros, coalesce(cg.n, 0) fact_cegid, coalesce(su.n, 0) fact_sumied,
         cg.primera cegid_primera, su.primera sumied_primera, gd.desde gc_desde,
         (fi.withholding_rate_id is not null) or coalesce(cg.con_retencion, false) retencion,
         (fi.usual_tax_rate_ids is not null and cardinality(fi.usual_tax_rate_ids) > 0) or coalesce(cg.con_iva, false) iva,
         (fi.payment_method is not null or fo.party_id is not null) forma_cobro,
         (ce.party_id is not null) certificado,
         exists (select 1 from fuentes f where f.party_id = a.party_id and f.tipo = 'contact') contacto_bitrix,
         exists (select 1 from cegid_cli z where z.party_id = a.party_id and (z.correo is not null or z.telefono is not null)) contacto_cegid,
         exists (select 1 from public.conta_gc_cliente g where g.account_id = :cuenta and g.party_id = a.party_id and nullif(trim(g.correo), '') is not null) contacto_gc,
         (nullif(trim(fi.email), '') is not null or nullif(trim(fi.phone), '') is not null) contacto_fiscal,
         coalesce(cv.n, 0) conversaciones
    from activos a
    left join tramites t on t.party_id = a.party_id
    left join tareas k on k.party_id = a.party_id
    left join nota n on n.party_id = a.party_id
    left join contratado c on c.party_id = a.party_id
    left join actividad x on x.party_id = a.party_id
    left join notas no on no.party_id = a.party_id
    left join recibos r on r.party_id = a.party_id
    left join gc_cobros o on o.party_id = a.party_id
    left join cegid cg on cg.party_id = a.party_id
    left join sumied su on su.party_id = a.party_id
    left join gc_desde gd on gd.party_id = a.party_id
    left join fiscal fi on fi.party_id = a.party_id
    left join forma fo on fo.party_id = a.party_id
    left join certificado ce on ce.party_id = a.party_id
    left join conversaciones cv on cv.party_id = a.party_id
),
medidas(orden, medida, n) as (
  select 0, 'clientes activos (la población)', count(*) from filas
  union all select 11, '1 · con trámites abiertos', count(*) filter (where tramites > 0) from filas
  union all select 12, '1 · con trámites abiertos y ninguna tarea abierta', count(*) filter (where tramites > 0 and tareas = 0) from filas
  union all select 13, '1 · con tareas abiertas', count(*) filter (where tareas > 0) from filas
  union all select 21, '2 · con «Al mes» (nota de cargo)', count(*) filter (where nota_cent is not null) from filas
  union all select 22, '2 · con «Contratado» (suscripciones activas)', count(*) filter (where contratado_cent is not null) from filas
  union all select 23, '2 · con los dos y distintos (más de 1 €)', count(*) filter (where nota_cent is not null and contratado_cent is not null and abs(nota_cent - contratado_cent) > 100) from filas
  union all select 31, '3 · «Contratado» con un servicio repetido', count(*) filter (where contratado_filas > contratado_servicios) from filas
  union all select 41, '4 · con actividad de la copia de Bitrix24', count(*) filter (where act_bitrix > 0) from filas
  union all select 42, '4 · con actividad que no es de Bitrix24', count(*) filter (where act_otra > 0) from filas
  union all select 43, '4 · con notas en la ficha', count(*) filter (where notas > 0) from filas
  union all select 44, '4 · con solo actividad de Bitrix24 (nada más)', count(*) filter (where act_bitrix > 0 and act_otra = 0 and notas = 0) from filas
  union all select 51, '5 · con recibos (notas de cargo)', count(*) filter (where recibos > 0) from filas
  union all select 52, '5 · con cobros de GoCardless enlazados', count(*) filter (where gc_cobros > 0) from filas
  union all select 53, '5 · con facturas de DiezREC (por NIF)', count(*) filter (where fact_cegid > 0) from filas
  union all select 54, '5 · con facturas de Sumied', count(*) filter (where fact_sumied > 0) from filas
  union all select 55, '5 · con facturas y sin ningún cobro enlazado', count(*) filter (where (fact_cegid + fact_sumied) > 0 and recibos = 0 and gc_cobros = 0) from filas
  union all select 61, '6 · con IVA (Sumied o DiezREC)', count(*) filter (where iva) from filas
  union all select 62, '6 · con retención (Sumied o DiezREC)', count(*) filter (where retencion) from filas
  union all select 63, '6 · con forma de cobro', count(*) filter (where forma_cobro) from filas
  union all select 64, '6 · con certificado', count(*) filter (where certificado) from filas
  union all select 71, '7 · con contacto en Bitrix24', count(*) filter (where contacto_bitrix) from filas
  union all select 72, '7 · sin contacto en Bitrix24 y con correo o teléfono en DiezREC', count(*) filter (where not contacto_bitrix and contacto_cegid) from filas
  union all select 73, '7 · sin contacto en Bitrix24 y con correo en GoCardless', count(*) filter (where not contacto_bitrix and contacto_gc) from filas
  union all select 74, '7 · sin contacto en Bitrix24 y con correo o teléfono fiscal', count(*) filter (where not contacto_bitrix and contacto_fiscal) from filas
  union all select 75, '7 · con WhatsApp o correo en la base', count(*) filter (where conversaciones > 0) from filas
  union all select 76, '7 · sin ningún contacto en ninguna fuente', count(*) filter (where not (contacto_bitrix or contacto_cegid or contacto_gc or contacto_fiscal)) from filas
  union all select 81, '8 · «Cliente desde» de GoCardless en los últimos 3 meses', count(*) filter (where gc_desde >= date '2026-09-19') from filas
  union all select 82, '8 · … y con una factura más antigua', count(*) filter (where gc_desde >= date '2026-09-19' and least(cegid_primera, sumied_primera) < gc_desde) from filas
  union all select 83, '8 · sin fecha de GoCardless y con factura', count(*) filter (where gc_desde is null and coalesce(cegid_primera, sumied_primera) is not null) from filas
)
select m.medida, m.n, round(100.0 * m.n / nullif((select n from medidas where orden = 0), 0), 1) as pct
  from medidas m order by m.orden;

rollback;
