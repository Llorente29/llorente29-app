-- scripts/conta/produccion/cuentas/claude-project-thread-mit2px-fuentes.sql
--
-- FC5 · SOLO LEE. SOLO NÚMEROS (T11). Lo que rellena la 0430 en las fichas de QBO (la misma consulta que ella) y lo que queda.
-- Al final, el código de ERP10 de cada cliente facturado en 2026 al que aún le faltará la dirección, el NIF bueno o el correo.
with
  e as (select id, account_id from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4'), -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
  propios as (select lower(btrim(c.email)) correo from e join public.company c on c.account_id = e.account_id where c.id in (e.id, 'dc43e21d-2992-4eb3-a378-c867f86d6644') and c.email is not null), -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
  pob as materialized (  -- los clientes con facturación y algún hueco
    select e.id company_id, e.account_id, p.id party_id, public.party_nif(p.tax_id) nif, public._conta_nif_clase(p.tax_id) clase, coalesce(nullif(btrim(f.legal_name), ''), p.name) quien, p.name ficha_nombre,
           f.party_id is not null habia_fila, nullif(btrim(f.fiscal_street), '') calle, nullif(btrim(f.fiscal_postal_code), '') cp, nullif(btrim(f.fiscal_city), '') ciudad,
           nullif(btrim(f.fiscal_province), '') provincia, nullif(btrim(f.email), '') correo, nullif(btrim(f.phone), '') telefono, coalesce(f.country_code, 'ES') = 'ES' espana
      from e join public.party p on p.account_id = e.account_id and p.archived_at is null -- quieta: solo se mide, y las fichas no se trabajan mientras se ensaya
      left join public.customer_fiscal f on f.party_id = p.id -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
     where num_nulls(nullif(btrim(f.fiscal_street), ''), nullif(btrim(f.fiscal_postal_code), ''), nullif(btrim(f.fiscal_city), ''), nullif(btrim(f.fiscal_province), ''), nullif(btrim(f.email), ''), nullif(btrim(f.phone), '')) > 0
       and (exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.id and i.status = 'emitida') -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
         or exists (select 1 from public.conta_linea l where l.company_id = e.id and l.party_id = p.id and l.desde <= current_date and (l.hasta is null or l.hasta >= date_trunc('month', current_date)))) -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
  ),
  gc as materialized (  -- cada cliente de GoCardless con su dirección y su teléfono; lo que se repite en tres o más no es de ninguno (sería el del despacho)
    select g.company_id, g.gc_id, g.party_id ficha, public.party_nif(g.nif) n, g.nombre, g.correo, d.calle, btrim(d.cp) cp, d.ciudad, d.provincia, d.pais, public._conta_telefono(d.telefono) tel,
           count(*) over (partition by upper(d.calle), d.cp) veces_dir, count(*) over (partition by public._conta_telefono(d.telefono)) veces_tel, count(*) over (partition by lower(g.correo)) veces_correo
      from e join public.conta_gc_cliente g on g.account_id = e.account_id left join public.conta_gc_cliente_datos d on d.company_id = g.company_id and d.gc_id = g.gc_id -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
  ),
  nom as (  -- el mismo nombre: un solo cliente de GoCardless de QBO, sin otra ficha, y una sola ficha con ese nombre
    select b.party_id, min(g.gc_id) gc_id from pob b join gc g on g.company_id = b.company_id and public._conta_nombre_comparar(g.nombre, b.quien) = 'igual'
     group by b.party_id, b.account_id, b.quien having count(*) = 1 and bool_and(g.ficha is null or g.ficha = b.party_id)
        and not exists (select 1 from public.party q where q.account_id = b.account_id and q.id <> b.party_id and q.archived_at is null and public._conta_nombre_comparar(q.name, b.quien) = 'igual') -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
  ),
  crudo as materialized (
    select x.party_id, x.prio, row_number() over (partition by x.party_id, x.prio order by x.otra, x.gc_id) orden, x.fuente, x.direccion, x.cp, x.poblacion, x.provincia, x.email, x.telefonos from (
      select b.party_id, case when g.ficha = b.party_id or k.party_id is not null then 1 when g.n = b.nif and b.clase <> '' then 2 else 3 end prio, g.company_id <> b.company_id otra, g.gc_id,
             case when g.ficha = b.party_id or k.party_id is not null then 'GoCardless (su cliente enlazado)' when g.n = b.nif and b.clase <> '' then 'GoCardless (mismo NIF)' else 'GoCardless (mismo nombre)' end fuente,
             case when g.veces_dir < 3 and coalesce(g.pais, 'ES') = 'ES' then g.calle end direccion, g.cp, g.ciudad poblacion, g.provincia, case when g.veces_correo < 3 then g.correo end email, case when g.veces_tel < 3 then g.tel end telefonos
        from pob b join gc g on true
        left join public.conta_cobro_cliente k on k.company_id = g.company_id and k.party_id = b.party_id and k.gc_cliente_id = g.gc_id -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
        left join nom m on m.party_id = b.party_id and m.gc_id = g.gc_id and g.company_id = b.company_id
       where g.ficha = b.party_id or k.party_id is not null or (g.n = b.nif and b.clase <> '') or m.party_id is not null) x
  ),
  dirs as (  -- la dirección de cada fila, limpia (el código postal y la ciudad que vengan dentro de la calle, fuera)
    select c.party_id, c.prio, c.orden, c.fuente, btrim(regexp_replace(case when c.direccion ~ ('\m' || c.cp || '\M') then public.conta_direccion_partir(c.direccion, c.cp) ->> 'calle' else c.direccion end, '\s+', ' ', 'g'), ' ,;') calle,
           c.cp, btrim(regexp_replace(c.poblacion, '\s+', ' ', 'g')) ciudad
      from crudo c where c.prio <= 3 and c.cp ~ '^\d{5}$' and exists (select 1 from public.conta_provincia_cp z where z.prefijo = left(c.cp, 2)) -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
  ),
  dir as (
    select distinct on (b.party_id) b.party_id, d.fuente, d.calle, d.cp, d.ciudad
      from pob b join dirs d on d.party_id = b.party_id
     where b.espana and (b.calle is null or b.cp is null or b.ciudad is null)
       and d.calle ~ '[[:alpha:]]{3}' and length(d.calle) between 5 and 200 and d.calle !~ '\m\d{5}\M' and length(d.ciudad) between 2 and 80 and d.ciudad ~ '^[[:alpha:]]'
       and regexp_replace(upper(public._conta_sin_tildes(d.calle)), '[^A-Z0-9]', '', 'g') <> regexp_replace(upper(public._conta_sin_tildes(d.ciudad)), '[^A-Z0-9]', '', 'g')
       and (b.cp is null or b.cp = d.cp) and (b.ciudad is null or regexp_replace(upper(public._conta_sin_tildes(b.ciudad)), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(public._conta_sin_tildes(d.ciudad)), '[^A-Z0-9]', '', 'g'))
       and (b.calle is null or (
         exists (select 1 from regexp_split_to_table(upper(public._conta_sin_tildes(b.calle)), '[^A-Z0-9]+') w join regexp_split_to_table(upper(public._conta_sin_tildes(d.calle)), '[^A-Z0-9]+') v on v = w
                  where length(w) >= 4 and w !~ '\d' and w not in ('CALLE', 'AVENIDA', 'AVDA', 'PLAZA', 'PASEO', 'CAMINO', 'CARRER', 'CARRETERA', 'RONDA', 'TRAVESIA', 'PISO', 'PUERTA', 'PLANTA', 'LOCAL', 'BAJO', 'ESCALERA', 'PORTAL', 'BLOQUE', 'NUMERO', 'SANTA', 'SANTO', 'MADRID'))
         and ((regexp_match(b.calle, '\d+'))[1] is null or (regexp_match(d.calle, '\d+'))[1] is null or (regexp_match(b.calle, '\d+'))[1]::numeric = (regexp_match(d.calle, '\d+'))[1]::numeric)))
     order by b.party_id, d.prio, d.orden
  ),
  plan0 as (
    select b.*, case when b.calle is null then d.calle end n_calle, case when b.cp is null then d.cp end n_cp, case when b.ciudad is null then d.ciudad end n_ciudad, d.fuente f_dir,
           c.v n_correo, c.f f_correo, t.v n_telefono, t.f f_telefono
      from pob b left join dir d on d.party_id = b.party_id
      left join lateral (select lower(btrim(r.email)) v, r.fuente f from crudo r where r.party_id = b.party_id and b.correo is null and public._conta_correo_ok(btrim(r.email)) and lower(btrim(r.email)) not in (select correo from propios) order by r.prio, r.orden limit 1) c on true
      left join lateral (select public._conta_telefono(x) v, r.fuente f from crudo r cross join lateral regexp_split_to_table(coalesce(r.telefonos, ''), '[,;/]|\s{2,}|\s-\s') x
                          where r.party_id = b.party_id and b.telefono is null and public._conta_telefono(x) is not null order by r.prio, r.orden, x limit 1) t on true
  ),
  plan as (
    select plan0.*, null::text n_nif, null::text f_nif, null::text n_nombre, null::text f_nombre, null::text n_tipo,
           case when provincia is null and espana and coalesce(cp, n_cp) ~ '^\d{5}$' then (select z.provincia from public.conta_provincia_cp z where z.prefijo = left(coalesce(cp, n_cp), 2)) end n_provincia -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
      from plan0
  ),
  x as materialized (select p.*, exists (select 1 from public.customer_invoice i where i.company_id = p.company_id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01') y, (calle is null or cp is null or ciudad is null) d, num_nonnulls(n_calle, n_cp, n_ciudad) > 0 and coalesce(calle, n_calle) is not null and coalesce(cp, n_cp) is not null and coalesce(ciudad, n_ciudad) is not null nd, -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
    coalesce((select max(k.codigo) from public.conta_cegid_cliente k where k.company_id = p.company_id and public.party_nif(k.nif) = p.nif), 0) codigo from plan p) -- quieta: solo se mide, y las fichas y sus fuentes no se trabajan mientras se ensaya
select clave, valor from (
  select 1 o, 'fichas con algún hueco' clave, count(*) filter (where true)::text valor from x
  union all select 2, '2026 · con hueco', count(*) filter (where y)::text from x
  union all select 3, '2026 · sin dirección', count(*) filter (where y and d)::text from x
  union all select 4, '2026 · dirección que rellena', count(*) filter (where y and nd)::text from x
  union all select 5, '2026 · dirección del cliente enlazado o su NIF', count(*) filter (where y and nd and f_dir not like '%nombre%')::text from x
  union all select 6, '2026 · dirección por el nombre', count(*) filter (where y and nd and f_dir like '%nombre%')::text from x
  union all select 7, '2026 · teléfono por el nombre', count(*) filter (where y and n_telefono is not null and f_telefono like '%nombre%')::text from x
  union all select 8, '2026 · rellena sin número en la calle', count(*) filter (where y and n_calle is not null and n_calle !~ '\d')::text from x
  union all select 9, '2026 · rellena una calle de menos de 9 letras', count(*) filter (where y and length(n_calle) < 9)::text from x
  union all select 10, '2026 · sin correo', count(*) filter (where y and correo is null)::text from x
  union all select 11, '2026 · correo que rellena', count(*) filter (where y and n_correo is not null)::text from x
  union all select 12, '2026 · correo por el nombre', count(*) filter (where y and n_correo is not null and f_correo like '%nombre%')::text from x
  union all select 13, '2026 · sin teléfono', count(*) filter (where y and telefono is null)::text from x
  union all select 14, '2026 · teléfono que rellena', count(*) filter (where y and n_telefono is not null)::text from x
  union all select 15, '2026 · quedan sin dirección', count(*) filter (where y and d and not nd)::text from x
  union all select 16, '2026 · quedan sin dirección y con NIF que no vale', count(*) filter (where y and d and not nd and clase = '')::text from x
  union all select 17, '2026 · NIF que no vale', count(*) filter (where y and clase = '')::text from x
  union all select 18, 'todas · dirección que rellena', count(*) filter (where nd)::text from x
  union all select 19, 'todas · correo que rellena', count(*) filter (where n_correo is not null)::text from x
  union all select 20, 'todas · teléfono que rellena', count(*) filter (where n_telefono is not null)::text from x
  union all select 30, 'GoCardless · clientes leídos', count(*)::text from gc
  union all select 31, 'GoCardless · con dirección', count(calle)::text from gc
  union all select 32, 'GoCardless · con teléfono', count(tel)::text from gc
  union all select 33, 'GoCardless · fichas con hueco que casan', count(distinct party_id)::text from crudo
  union all select 34, 'GoCardless · fichas con hueco que casan y con dirección', count(distinct party_id)::text from crudo where direccion is not null
  union all select 40, 'sin dirección · cliente ' || lpad((row_number() over (order by codigo, party_id))::text, 3, '0'), codigo::text from x where y and d and not nd
  union all select 41, 'NIF que no vale · cliente ' || lpad((row_number() over (order by codigo, party_id))::text, 3, '0'), codigo::text from x where y and clase = ''
  union all select 42, 'sin correo · cliente ' || lpad((row_number() over (order by codigo, party_id))::text, 3, '0'), codigo::text from x where y and correo is null and n_correo is null
  union all select 43, 'sin teléfono · cliente ' || lpad((row_number() over (order by codigo, party_id))::text, 3, '0'), codigo::text from x where y and telefono is null and n_telefono is null
) z order by o, clave;
