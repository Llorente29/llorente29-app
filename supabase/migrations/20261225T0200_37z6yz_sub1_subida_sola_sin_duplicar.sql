-- supabase/migrations/20261225T0200_37z6yz_sub1_subida_sola_sin_duplicar.sql
-- cambia: public.conta_erp10_salida_empresa · prueba: supabase/staging/sql/20261225_37z6yz_sub1_subida_sola_sin_duplicar_prueba.sql
-- cambia: public.conta_erp10_traida_libros_cuenta · prueba: supabase/staging/sql/20261225_37z6yz_sub1_subida_sola_sin_duplicar_prueba.sql
-- cambia: public.conta_erp10_traida_libros · prueba: supabase/staging/sql/20261225_37z6yz_sub1_subida_sola_sin_duplicar_prueba.sql
-- cambia: public._conta_traida_libros_parecido(uuid,text,jsonb,text[],uuid) · prueba: supabase/staging/sql/20261225_37z6yz_sub1_subida_sola_sin_duplicar_prueba.sql
-- cambia: public.conta_erp10_traida_libros_meter(uuid,text,jsonb,jsonb,text[]) · prueba: supabase/staging/sql/20261225_37z6yz_sub1_subida_sola_sin_duplicar_prueba.sql
-- cambia: public._conta_traida_libros_vivas() · prueba: supabase/staging/sql/20261225_37z6yz_sub1_subida_sola_sin_duplicar_prueba.sql
-- cambia: public.conta_erp10_recibidas_pendientes(integer) · prueba: supabase/staging/sql/20261225_37z6yz_sub1_subida_sola_sin_duplicar_prueba.sql
-- cambia: public.conta_erp10_recibidas_solas_poner(uuid,boolean) · prueba: supabase/staging/sql/20261225_37z6yz_sub1_subida_sola_sin_duplicar_prueba.sql
-- cambia: public._conta_erp10_gastos_sin_entrar(interval) · prueba: supabase/staging/sql/20261225_37z6yz_sub1_subida_sola_sin_duplicar_prueba.sql
--
-- SUB1 (Julio, 24/12/2026, sobre subir solo a Cegid lo de todos los clientes: «sí, hazlo y encárgate de comprobar que es correcto, y si lo es hazlo para todos y para
-- los futuros. Pero siempre tiene que comprobar que de Sumied a Cegid o de Cegid a Sumied NO SE VA A DUPLICAR asiento, factura, o cualquier dato»).
-- Medido ese día: 298 facturas de 123 autónomos guardadas en Sumied y sin subir; 15 ya las había tecleado alguien en Cegid, casi todas solo con las últimas cifras de su
-- número. Y en los cuatro autónomos «encendidos» el 24/12 tampoco subía nada: les faltaba la fila de conta_erp10_libro_ingresos.
--
-- 1 · De Cegid a Sumied. La tecleada con el número corto se casa sola con la de Sumied si no hay duda (_conta_traida_libros_la_misma); la que deja duda se aparta
--     (_conta_traida_libros_dudosa): el mismo total y día con otro proveedor, el número corto a más de cinco días, un gasto y una factura iguales, o la que Sumied ya
--     subió y alguien ha vuelto a teclear.
-- 2 · De Sumied a Cegid. Una recibida solo sube con los libros de Cegid de ese cliente leídos hace menos de tres horas y sin nada parecido allí ni en Sumied
--     (_conta_erp10_recibida_duda). La función vuelve a mirarlo en Cegid justo antes de escribir (erp10RecibidaApi.ts).
-- 3 · Quién sube. conta_erp10_subida_repasar(), cada cuarto de hora, enciende la subida de los elegidos en cuanto su Cegid está leído entero y casado y su
--     último cuadre no tiene del 4.º trimestre más que lo que falta por subir; con     conta_erp10_traida_libros_cuenta.subida = 'todos', la de todos y la de los que entren después. Al que una persona se la apaga, no se la vuelve a encender.
-- 4 · Se enciende la traída de los libros de Cegid (estaba en «mirar» desde el 22/12, con lo que entraría ya probado) y se eligen los nueve primeros clientes.
-- Sube lo del 01/10/2026 en adelante. Los tickets con el IVA al gasto siguen sin subir. Nada en el camino del pedido; nada va a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261225T0200_37z6yz_sub1_subida_sola_sin_duplicar.down.sql (lo que ya haya subido a Cegid se queda).

alter table public.conta_erp10_salida_empresa add column if not exists subida_elegida boolean not null default false;
alter table public.conta_erp10_salida_empresa add column if not exists recibidas_solas_en timestamptz;
alter table public.conta_erp10_salida_empresa add column if not exists subida_antes jsonb;
comment on column public.conta_erp10_salida_empresa.subida_elegida is 'SUB1 · De los primeros: conta_erp10_subida_repasar() le enciende la subida en cuanto su Cegid está leído y casado.';
comment on column public.conta_erp10_salida_empresa.recibidas_solas_en is 'SUB1 · Cuándo encendió Sumied la subida de sus recibidas, o cuándo la apagó una persona: con fecha no se enciende sola.';
comment on column public.conta_erp10_salida_empresa.subida_antes is 'SUB1 · Cómo estaba antes de encenderla Sumied, para la vuelta atrás.';
alter table public.conta_erp10_traida_libros_cuenta add column if not exists subida text not null default 'elegidas' check (subida in ('elegidas', 'todos'));
comment on column public.conta_erp10_traida_libros_cuenta.subida is 'SUB1 · A quién se le enciende sola la subida de las recibidas a Cegid: a los elegidos, o a todos los autónomos y a los que entren después.';

-- ── Un número de factura tecleado corto: las últimas cifras del entero (los dos, ya con conta_clave_numero). ──
create or replace function public._conta_numero_corto(p_corto text, p_entero text) returns boolean language sql immutable parallel safe as $$
  select coalesce(length(p_corto) >= 3 and length(p_corto) < length(p_entero) and right(p_entero, length(p_corto)) = p_corto, false)
$$;

-- ── 1 · La recibida de Cegid que es, sin duda, una de Sumied aún sin unir, tecleada con otro número: devuelve el número entero con el que se casa. ──
-- El mismo proveedor (N.I.F.), el mismo total con su signo, el mismo año y 31 días o menos; y el número corto, o el mismo día con un número de los que se inventan al
-- teclear (seis letras o menos, o ninguno). Una sola candidata; por el día, además, ninguna otra igual esperando en Cegid.
create or replace function public._conta_traida_libros_la_misma(p_company uuid, p_clave text, p_doc jsonb) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_num text := public.conta_clave_numero(p_doc->>'factura'); v_nif text := public._conta_nif_clave(p_doc->>'nif'); v_fecha date := nullif(p_doc->>'fecha', '')::date;
  v_total bigint := round(coalesce(nullif(p_doc->>'total', ''), '0')::numeric * 100); v_n int; v_iguales int; v_cortas int; v_numero text;
begin
  if split_part(p_clave, '|', 1) <> 'recibida' or v_nif is null or v_fecha is null or v_total = 0 then return null; end if;
  select count(*), count(*) filter (where q.num = v_num), count(*) filter (where q.corta), min(q.invoice_number) filter (where q.corta or not q.hay_corta)
    into v_n, v_iguales, v_cortas, v_numero
    from (select c.*, bool_or(c.corta) over () as hay_corta from (
      select i.invoice_number, public.conta_clave_numero(i.invoice_number) as num, public._conta_numero_corto(v_num, public.conta_clave_numero(i.invoice_number)) as corta, i.invoice_date
        from public.supplier_invoice i left join public.supplier s on s.id = i.supplier_id and s.account_id = i.account_id
       where i.company_id = p_company and i.status not in ('anulada', 'descartada') and i.discarded_at is null
         and round((case when i.doc_kind = 'credit_note' then -abs(i.grand_total) else i.grand_total end) * 100) = v_total
         and extract(year from i.invoice_date) = extract(year from v_fecha) and abs(i.invoice_date - v_fecha) <= 31
         and public._conta_nif_clave(coalesce(s.tax_id, i.issuer_tax_id, i.reading->'factura'->'proveedor'->>'nif')) = v_nif
         and not exists (select 1 from public._conta_traida_libros_claves(p_company, i.id))) c
     where c.num is not null and (c.num = v_num or c.corta or (c.invoice_date = v_fecha and length(c.num) > 6 and coalesce(length(v_num), 0) <= 6))) q;
  if v_n = 0 or v_iguales > 0 then return null; end if;            -- nada, o ya se casa por su número
  if v_cortas = 1 then return v_numero; end if;
  if v_cortas > 1 or v_n > 1 then return null; end if;
  if exists (select 1 from public.conta_erp10_traida_libros_doc d join public.conta_erp10_traida_libros_doc yo on yo.company_id = d.company_id and yo.clave = p_clave
              where d.company_id = p_company and d.clave <> p_clave and d.tipo = 'recibida' and d.estado in ('espera', 'retenido')
                and d.importe = yo.importe and d.tercero is not distinct from yo.tercero and abs(d.fecha - v_fecha) <= 5) then return null; end if;
  return v_numero;
end $$;

-- ── 1 · Las dudas que faltaban al traer (las mira _conta_traida_libros_parecido cuando no ha visto otra). ──
create or replace function public._conta_traida_libros_dudosa(p_company uuid, p_clave text, p_doc jsonb, p_doc_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_tipo text := split_part(p_clave, '|', 1); v_num text := public.conta_clave_numero(p_doc->>'factura'); v_nif text := public._conta_nif_clave(p_doc->>'nif');
  v_fecha date := nullif(p_doc->>'fecha', '')::date; v_total bigint := abs(round(coalesce(nullif(p_doc->>'total', ''), nullif(p_doc->>'importe', ''), '0')::numeric * 100)); v_r record;
begin
  if v_tipo not in ('recibida', 'otro_gasto') or v_fecha is null or v_total = 0 then return null; end if;
  select q.* into v_r from (
    select i.invoice_number, i.invoice_date, i.grand_total, abs(i.invoice_date - v_fecha) as dias, round(abs(i.grand_total) * 100) = v_total as mismo_total,
           n.num, v_nif is not null and v_nif = any (n.nifs) as suyo, vi.numero as subida, vi.numero is null and k.clave is null as suelta,
           public._conta_numero_corto(v_num, n.num) or public._conta_numero_corto(n.num, v_num) as corta
      from public.supplier_invoice i left join public.supplier s on s.id = i.supplier_id and s.account_id = i.account_id
     cross join lateral (select public.conta_clave_numero(i.invoice_number) as num,
                                array_remove(array[public._conta_nif_clave(s.tax_id), public._conta_nif_clave(i.issuer_tax_id), public._conta_nif_clave(i.reading->'factura'->'proveedor'->>'nif')], null) as nifs) n
      left join lateral (select v.numero from public.conta_erp10_vinculo v where v.company_id = p_company and v.doc_id = i.id and v.modo = 'estimacion' and v.clase = 'recibida' and v.origen = 'sumied' limit 1) vi on true
      left join lateral (select c.clave from public._conta_traida_libros_claves(p_company, i.id) c limit 1) k on true
     where i.company_id = p_company and i.id is distinct from p_doc_id and i.status not in ('anulada', 'descartada') and i.discarded_at is null
       and i.invoice_date between v_fecha - 200 and v_fecha + 200) q
   where case when v_tipo = 'otro_gasto' then q.mismo_total and q.dias <= 3 and (q.subida is not null or q.suelta)
              -- La subió Sumied y alguien la ha vuelto a teclear.
              when q.subida is not null then q.suyo and q.mismo_total and (q.num = v_num or q.corta or (q.dias = 0 and length(q.num) > 6 and coalesce(length(v_num), 0) <= 6))
              when q.suelta then (q.suyo and q.corta and (q.mismo_total or (q.dias <= 5 and least(length(q.num), length(v_num)) >= 4))) or (q.mismo_total and q.dias = 0)
              else false end
   order by q.subida is not null desc, q.mismo_total desc, q.dias limit 1;
  if found then
    if v_r.subida is not null then
      return format('Está dos veces en ERP10: la subió Sumied con el n.º %s (factura %s) y esta, la n.º %s, es la misma tecleada a mano. Borra allí la n.º %s.',
                    v_r.subida, coalesce(v_r.invoice_number, 'sin número'), split_part(p_clave, '|', 4), split_part(p_clave, '|', 4));
    end if;
    return format('Se parece a la factura recibida %s, del %s, de %s €%s, que Sumied ya tiene.', coalesce(v_r.invoice_number, 'sin número'), to_char(v_r.invoice_date, 'DD/MM/YYYY'), v_r.grand_total,
                  case when v_tipo = 'recibida' and not v_r.suyo then ' y otro proveedor' else '' end);
  end if;
  if v_tipo = 'recibida' then
    select m.numero, m.fecha into v_r from public.conta_otro_movimiento m
     where m.company_id = p_company and m.tipo = 'gasto' and m.fecha between v_fecha - 3 and v_fecha + 3 and not exists (select 1 from public._conta_traida_libros_claves(p_company, m.id))
       and round((select coalesce(sum(l.importe), 0) from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id) * 100) = v_total limit 1;
    if found then return format('Se parece al otro gasto n.º %s, del %s, que se apuntó en Sumied por el mismo importe.', v_r.numero, to_char(v_r.fecha, 'DD/MM/YYYY')); end if;
  end if;
  return null;
end $$;

-- ── 2 · ¿Por qué no puede subir ahora esta recibida? Nulo: Cegid está leído y no hay nada que se le parezca, ni allí ni ya unido en Sumied. ──
create or replace function public._conta_erp10_recibida_duda(p_invoice uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare v public.supplier_invoice; v_num text; v_nif text; v_r record;
begin
  select * into v from public.supplier_invoice where id = p_invoice;
  if v.id is null or v.company_id is null or v.invoice_date is null then return 'Le falta la fecha o la empresa.'; end if;
  if not exists (select 1 from public.conta_erp10_traida_libros t where t.company_id = v.company_id and t.ultima_bien_en > now() - interval '3 hours'
                    and t.entera_en > now() - interval '36 hours'
                    and coalesce(t.sin_leer ->> ('recibida|' || extract(year from v.invoice_date)::int), '0') = '0'
                    and coalesce(t.sin_leer ->> ('otro_gasto|' || extract(year from v.invoice_date)::int), '0') = '0') then
    return 'espera a que Sumied vuelva a leer el Cegid de este cliente';
  end if;
  v_num := public.conta_clave_numero(v.invoice_number);
  v_nif := public._conta_nif_clave(coalesce((select s.tax_id from public.supplier s where s.id = v.supplier_id and s.account_id = v.account_id), v.issuer_tax_id));
  -- En Cegid, sin entrar todavía en Sumied: el mismo número, entero o corto, o el mismo total a 20 días o menos.
  select d.factura, d.fecha, d.importe into v_r from public.conta_erp10_traida_libros_doc d cross join lateral (select public.conta_clave_numero(d.factura) as num) q
   where d.company_id = v.company_id and d.tipo in ('recibida', 'otro_gasto', 'bien') and (d.estado in ('espera', 'retenido') or (d.estado = 'descartado' and v.not_duplicate_confirmed_at is null))
     and (q.num = v_num or (least(length(q.num), length(v_num)) >= 4 and (public._conta_numero_corto(q.num, v_num) or public._conta_numero_corto(v_num, q.num)))
          or (abs(abs(d.importe) - abs(v.grand_total)) <= 0.02 and abs(coalesce(d.fecha, v.invoice_date) - v.invoice_date) <= 20))
   order by abs(abs(d.importe) - abs(v.grand_total)) limit 1;
  if found then
    return format('puede ser la %s del %s, de %s €, que alguien ha metido en Cegid: hay que mirar si es la misma', coalesce(nullif(btrim(v_r.factura), ''), 'que no lleva número'), coalesce(to_char(v_r.fecha, 'DD/MM/YYYY'), 'día sin poner'), v_r.importe);
  end if;
  if v.not_duplicate_confirmed_at is not null then return null; end if;
  -- Ya unida a Cegid en Sumied, o guardada antes en los libros y por subir (subiría esa): otra del mismo proveedor y total con su número, entero o corto; o un gasto sin factura del mismo importe y casi el mismo día.
  select o.invoice_number, o.invoice_date, exists (select 1 from public._conta_traida_libros_claves(v.company_id, o.id)) as unida into v_r from public.supplier_invoice o left join public.supplier os on os.id = o.supplier_id and os.account_id = o.account_id
   cross join lateral (select public.conta_clave_numero(o.invoice_number) as num) q
   where o.company_id = v.company_id and o.id <> v.id and o.status not in ('anulada', 'descartada') and o.discarded_at is null
     and round(abs(o.grand_total) * 100) = round(abs(v.grand_total) * 100) and (o.doc_kind = 'credit_note' or o.grand_total < 0) = (v.doc_kind = 'credit_note' or v.grand_total < 0)
     and abs(o.invoice_date - v.invoice_date) <= 200 and v_nif in (public._conta_nif_clave(os.tax_id), public._conta_nif_clave(o.issuer_tax_id))
     and (q.num = v_num or public._conta_numero_corto(q.num, v_num) or public._conta_numero_corto(v_num, q.num) or (o.invoice_date = v.invoice_date and least(coalesce(length(q.num), 0), coalesce(length(v_num), 0)) <= 6 and greatest(length(q.num), length(v_num)) > 6))
     and (exists (select 1 from public._conta_traida_libros_claves(v.company_id, o.id))
          or ((o.created_at, o.id) < (v.created_at, v.id) and exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = o.id))) order by 3 desc limit 1;
  if found then return format('se parece a la %s del %s, que ya está en ' || case when v_r.unida then 'Cegid' else 'los libros de Sumied' end || ': hay que mirar si es la misma', coalesce(v_r.invoice_number, 'que no lleva número'), to_char(v_r.invoice_date, 'DD/MM/YYYY')); end if;
  select m.numero, m.fecha into v_r from public.conta_otro_movimiento m
   where m.company_id = v.company_id and m.tipo = 'gasto' and m.fecha between v.invoice_date - 5 and v.invoice_date + 5
     and round((select coalesce(sum(l.importe), 0) from public.conta_otro_movimiento_linea l where l.movimiento_id = m.id) * 100) = round(abs(v.grand_total) * 100) limit 1;
  if found then return format('puede ser el otro gasto n.º %s del %s, del mismo importe: hay que mirar si es el mismo', v_r.numero, to_char(v_r.fecha, 'DD/MM/YYYY')); end if;
  return null;
end $$;

-- ── Los trozos que cambian en lo que ya hay, con su respaldo. ──
do $$
declare x record; v_def text; v_n int;
begin
  for x in select * from (values
      ('public._conta_traida_libros_parecido(uuid,text,jsonb,text[],uuid)', E'  return null;\nend ',
       E'  -- SUB1 · Lo que se teclea en ERP10 con otro número, otro proveedor o como otro gasto.\n  return public._conta_traida_libros_dudosa(p_company, p_clave, p_doc, p_doc_id);\nend '),
      ('public.conta_erp10_traida_libros_meter(uuid,text,jsonb,jsonb,text[])', E'      -- Se mete de verdad y se mira dónde ha caído.',
       E'      -- SUB1 · Tecleada en ERP10 con el número corto y, sin duda, una de Sumied: se casa con su número entero.\n'
       || E'      v_con := case when v_tipo = ''recibida'' then public._conta_traida_libros_la_misma(p_company, p_clave, p_doc) end;\n'
       || E'      if v_con is not null then v_lista := jsonb_build_array(p_doc || jsonb_build_object(''factura'', v_con)); end if;\n'
       || E'      -- Se mete de verdad y se mira dónde ha caído.'),
      ('public._conta_traida_libros_vivas()', 'when s.encendida then interval ''10 minutes''',
       'when s.encendida and s.libro_sola then interval ''10 minutes'' when s.encendida then interval ''30 minutes'' /* SUB1: el que solo sube gastos, cada media hora */'),
      ('public.conta_erp10_recibidas_pendientes(integer)', 'q.invoice_id is not null as reintento', 'coalesce(q.estado in (''enviando'', ''fallo''), false) /* SUB1: la parada no llegó a escribirse */ as reintento'),
      ('public.conta_erp10_recibidas_solas_poner(uuid,boolean)', 'set recibidas_solas = coalesce(p_encendida, false),', 'set recibidas_solas = coalesce(p_encendida, false), recibidas_solas_en = case when p_encendida then recibidas_solas_en else coalesce(recibidas_solas_en, now()) end /* SUB1: apagada por una persona, no se enciende sola */,'),
      ('public.conta_erp10_recibidas_pendientes(integer)', E'   order by c.company_id, c.invoice_date, c.numero, c.id\n',
       E'     -- SUB1 · Con su Cegid recién leído y sin nada parecido allí ni ya unido aquí. La que se cortó a medio mandar puede ser la que se ve allí: la reconoce la función.\n'
       || E'     and (c.reintento or public._conta_erp10_recibida_duda(c.id) is null)\n'
       || E'   -- Una de cada empresa y vuelta a empezar: la primera vez de una empresa sale una sola.\n   order by row_number() over (partition by c.company_id order by c.invoice_date, c.numero, c.id), c.company_id\n'),
      ('public._conta_erp10_gastos_sin_entrar(interval)', 'select z.company_id, z.account_id, z.desde, z.recibidas_solas, ',
       'select z.company_id, z.account_id, z.desde, z.recibidas_solas, z.recibidas_solas_en /* SUB1 */, '),
      ('public._conta_erp10_gastos_sin_entrar(interval)', 'or si.created_at >= z.desde) and g.cambiado_en < now() - p_hace',
       'or si.created_at >= z.desde) and greatest(g.cambiado_en, coalesce(z.recibidas_solas_en, ''-infinity'') + interval ''22 hours'' /* SUB1: recién encendida, un día para subir lo atrasado */) < now() - p_hace'),
      ('public._conta_erp10_gastos_sin_entrar(interval)', E'              else ''sigue en la cola de salida'' end,\n         -- Lo que no va a subir solo',
       E'              else coalesce(public._conta_erp10_recibida_duda(f.id) /* SUB1 */, ''sigue en la cola de salida'') end,\n         -- Lo que no va a subir solo'),
      ('public._conta_erp10_gastos_sin_entrar(interval)', E'         not f.cerrado and not f.anterior and f.recibidas_solas\n',
       E'         not f.cerrado and not f.anterior and f.recibidas_solas and public._conta_iva_al_gasto(f.id) is null /* SUB1: un ticket, una vez */\n')) t(firma, viejo, nuevo) loop
    v_def := pg_get_functiondef(x.firma::regprocedure);
    if strpos(v_def, x.nuevo) > 0 then continue; end if;   -- ya pasó
    v_n := (length(v_def) - length(replace(v_def, x.viejo, ''))) / length(x.viejo);
    if v_n <> 1 then raise exception 'SUB1: % no es la medida (el trozo sale % veces): no se toca.', x.firma, v_n; end if;
    if strpos(v_def, 'SUB1') = 0 then perform public._respaldar_funcion(x.firma, '20261225T0200_37z6yz_sub1_subida_sola_sin_duplicar'); end if;
    execute replace(v_def, x.viejo, x.nuevo);
  end loop;
end $$;

-- ── 3 · ¿Se le puede encender ya la subida? Nulo: sí. ──
create or replace function public._conta_erp10_subida_porque_no(p_company uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare z public.conta_erp10_salida_empresa; t public.conta_erp10_traida_libros;
begin
  select * into z from public.conta_erp10_salida_empresa where company_id = p_company;
  if z.company_id is null or nullif(btrim(z.codigo_erp10), '') is null or coalesce(z.es_pruebas, false) or not public.cuenta_puede_salir(z.account_id) then return 'No tiene su código de ERP10.'; end if;
  if not exists (select 1 from public.company c where c.id = p_company and c.is_active) then return 'Está de baja.'; end if;
  if not z.encendida and z.en_prueba_item is null then return 'Tiene apagada la salida a ERP10.'; end if;
  if not exists (select 1 from public.company_tax_profile p where p.company_id = p_company and p.tax_regime in ('directa_normal', 'directa_simplificada')) then return 'No es un autónomo en estimación directa.'; end if;
  if exists (select 1 from public.conta_erp10_libro_ingresos m where m.company_id = p_company and (m.modo <> 'libro_ingresos' or m.actividad is null)) then return 'Tiene puesto otro modo de salida.'; end if;
  if not exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id where k.code = 'erp10' and ac.account_id = z.account_id and ac.scope = 'company'
                    and ac.company_id = p_company and ac.status = 'connected' and coalesce(btrim(ac.external_account_id), '') <> '') then return 'No está conectado a ERP10.'; end if;
  if not exists (select 1 from public.company_activity a where a.company_id = p_company and a.ended_on is null and a.erp10_number is not null) then return 'Su actividad no tiene número de ERP10.'; end if;
  if coalesce((select x.estado from public.conta_alta_bloque_item x where x.company_id = p_company or x.id = z.en_prueba_item order by x.creado_en desc, x.id = z.en_prueba_item desc limit 1), '')
     in ('pendiente', 'en_curso', 'fallo') then return 'Su alta no ha acabado.'; end if;
  if not exists (select 1 from public.conta_erp10_traida_libros_cuenta c where c.account_id = z.account_id and c.modo = 'encendido') then return 'La traída de ERP10 está apagada.'; end if;
  select * into t from public.conta_erp10_traida_libros where company_id = p_company;
  if t.company_id is null or t.error is not null or t.ultima_bien_en is null or t.ultima_bien_en < now() - interval '12 hours' or t.entera_en is null or t.entera_en < now() - interval '36 hours' then return 'No consta leído entero su ERP10.'; end if;
  if exists (select 1 from jsonb_each_text(coalesce(t.sin_leer, '{}'::jsonb)) s where s.key ~ '^(recibida|otro_gasto)' and s.value <> '0') then return 'Hay algo en su ERP10 que Sumied no sabe leer.'; end if;
  if exists (select 1 from public.conta_erp10_traida_libros_doc d where d.company_id = p_company and d.tipo in ('recibida', 'otro_gasto', 'bien') and d.estado = 'espera') then return 'Hay algo en su ERP10 que aún no ha entrado en Sumied.'; end if;
  -- Cuadrado con ERP10: del 4.º trimestre de 2026 en adelante, ninguna diferencia en los libros salvo lo que falta por subir. Lo presentado no se toca.
  if not exists (select 1 from public.conta_erp10_cuadre c where c.company_id = p_company and c.estado in ('cuadra', 'no_cuadra')) then return 'Todavía no se ha cuadrado con ERP10.'; end if;
  if exists (select 1 from public.conta_erp10_cuadre_diferencia d where d.company_id = p_company and d.resuelta_en is null and d.libro in ('recibida', 'emitida', 'otro_gasto', 'otro_ingreso')
                and (d.ejercicio > 2026 or (d.ejercicio = 2026 and coalesce(d.trimestre, 4) = 4)) and not (d.libro = 'recibida' and d.campo in ('sin_numero', 'solo_sumied'))) then
    return 'Su último cuadre tiene diferencias del 4.º trimestre.';
  end if;
  return null;
end $$;

-- ── 3 · Encender uno: su libro, desde el 01/10/2026 y fuera de «en prueba». Las emitidas no: si alguna estaba puesta sin libro (no salía
-- nada), se apaga, y la que se emita en Sumied la dice el aviso de emitidas sin entrar. ──
create or replace function public._conta_erp10_subida_encender(p_company uuid, p_quien text) returns text
language plpgsql security definer set search_path = public as $$
declare v_no text; v_act int; v_libro int;
begin
  perform 1 from public.conta_erp10_salida_empresa where company_id = p_company for update;
  v_no := public._conta_erp10_subida_porque_no(p_company);
  if v_no is not null then return v_no; end if;
  select a.erp10_number into v_act from public.company_activity a where a.company_id = p_company and a.ended_on is null and a.erp10_number is not null order by a.is_main desc nulls last, a.erp10_number limit 1;
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad, grupos, cambiado_por_nombre)
  select z.company_id, z.account_id, 'libro_ingresos', v_act::text, '{"*": "01"}'::jsonb, p_quien from public.conta_erp10_salida_empresa z where z.company_id = p_company
  on conflict (company_id) do nothing;
  get diagnostics v_libro = row_count;
  update public.conta_alta_bloque_item i set estado = 'en_salida', en_salida_en = now(), actualizado_en = now(),
         (cuadre_id, cuadre_estado, cuadre_diferencias) = (select c.id, c.estado, c.diferencias from public.conta_erp10_cuadre c where c.company_id = p_company and c.estado in ('cuadra', 'no_cuadra') order by c.empezado_en desc limit 1)
    from public.conta_erp10_salida_empresa z where z.company_id = p_company and i.id = z.en_prueba_item and i.estado = 'en_prueba';
  update public.conta_erp10_salida_empresa
     set subida_antes = jsonb_build_object('encendida', encendida, 'recibidas_solas', recibidas_solas, 'libro_sola', libro_sola, 'desde', desde, 'en_prueba_item', en_prueba_item, 'libro', v_libro = 0),
         libro_sola = libro_sola and v_libro = 0, encendida = true, en_prueba_item = null, recibidas_solas = true, recibidas_solas_en = now(), desde = least(desde, date '2026-10-01'),
         cambiado_por = null, cambiado_por_nombre = p_quien, cambiado_en = now()
   where company_id = p_company;
  return null;
end $$;

create or replace function public.conta_erp10_subida_repasar() returns jsonb
language plpgsql security definer set search_path = public as $$
declare x record; v_no text; v_si int := 0; v_faltan int := 0; v_motivos jsonb := '{}'::jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('conta_erp10_subida_repasar'));
  for x in select z.company_id from public.conta_erp10_salida_empresa z join public.conta_erp10_traida_libros_cuenta c on c.account_id = z.account_id and c.modo = 'encendido'
             join public.company e on e.id = z.company_id and e.is_active
             join public.company_tax_profile p on p.company_id = z.company_id and p.tax_regime in ('directa_normal', 'directa_simplificada')
            where (z.subida_elegida or c.subida = 'todos') and z.recibidas_solas_en is null
              -- La que ya subía con su libro puesto (la primera autónoma) se queda como está.
              and not (z.recibidas_solas and exists (select 1 from public.conta_erp10_libro_ingresos m where m.company_id = z.company_id))
            order by z.company_id loop
    v_no := public._conta_erp10_subida_encender(x.company_id, 'Sumied (Julio, 24/12: para todos y para los futuros)');
    if v_no is null then v_si := v_si + 1;
    else v_faltan := v_faltan + 1; v_motivos := v_motivos || jsonb_build_object(v_no, coalesce((v_motivos->>v_no)::int, 0) + 1); end if;
  end loop;
  return jsonb_build_object('encendidas', v_si, 'esperan', v_faltan, 'motivos', v_motivos);
end $$;

do $$
declare f text;
begin
  foreach f in array array['_conta_numero_corto(text,text)', '_conta_traida_libros_la_misma(uuid,text,jsonb)', '_conta_traida_libros_dudosa(uuid,text,jsonb,uuid)', '_conta_erp10_recibida_duda(uuid)',
      '_conta_erp10_subida_porque_no(uuid)', '_conta_erp10_subida_encender(uuid,text)', 'conta_erp10_subida_repasar()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('conta-erp10-subida-repasar', '9-54/15 5-21 * * *', $cron$select public.conta_erp10_subida_repasar()$cron$);
  end if;
end $$;

-- ── 4 · La traída, encendida; y los nueve primeros. Los libros se vuelven a leer para que entre lo que esperaba. ──
do $$
declare v_n int;
begin
  update public.conta_erp10_traida_libros t set firmas = '{}'::jsonb from public.conta_erp10_traida_libros_cuenta c where c.account_id = t.account_id and c.modo = 'mirar';
  update public.conta_erp10_traida_libros_cuenta set modo = 'encendido', cambiado_por = null, cambiado_por_nombre = 'Julio, 24/12', cambiado_en = now() where modo = 'mirar';
  update public.conta_erp10_salida_empresa z set subida_elegida = true
    from public.conta_erp10_traida_libros_cuenta c where c.account_id = z.account_id and not coalesce(z.es_pruebas, false)
     and z.codigo_erp10 in ('22', '78', '435', '663', '840', '1281', '1369', '1499', '1546');
  get diagnostics v_n = row_count;
  if v_n > 9 then raise exception 'SUB1: salen % elegidos y se esperaban nueve como mucho.', v_n; end if;
end $$;
