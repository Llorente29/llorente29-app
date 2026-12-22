-- supabase/migrations/20261223T1300_3r3336_tre1_traer_no_une_distintas.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261223_3r3336_tre1_traer_no_une_distintas_prueba.sql
--
-- TRE1 · «Traer de ERP10» unía facturas que no son la misma. Buscaba en Sumied la recibida por proveedor + n.º + total y solo miraba la
-- fecha para ordenar: la «7» de 2026 se unía con la «7» de 2025, y dos iguales de ERP10, con la misma leída del PDF (ALT8d solo apartaba
-- las que Sumied había CREADO de otra clave). La que se unía mal no entraba en los libros. Ahora cada recibida trae las otras que ERP10
-- tiene con su proveedor, n.º y total («iguales», de todo lo leído; si no viene, se miran las de su lote) y las que se le parecen («vivas»), y:
--   1. la que ya es de OTRA de ERP10 (creada, unida o salida de Sumied con su vínculo) no vale. Si ERP10 ya no da esa otra, es que allí
--      le han cambiado el número: la unida o vinculada se une, como antes; la creada por la traída no entra otra vez y se dice;
--   2. es la misma si es del mismo año y con 31 días o menos entre las dos fechas (la regla de la traída sola, TLA1); primero la vinculada
--      a esa clave y después la de fecha más cercana. Si otra de las iguales de ERP10 está más cerca, es de esa otra;
--   3. si hay una libre con otra fecha del mismo año o a menos de 200 días (la ventana de TLA1), o que nadie ha aprobado, o sin fecha,
--      puede ser la misma mal leída: no entra y se dice qué hacer (antes de apuntar una factura, ver que no está ya);
--   4. fuera de ahí (la «7» de cada año), o si en Sumied ya se dijo «No es repetida», son dos: entra aparte, y se dice;
--   5. dos iguales de ERP10 (también la fecha) entran las dos, como allí, y se dice por si está repetida.
-- Medido en producción el 22/12: 10 recibidas unidas; 7 son la misma (con su vínculo) y 3, de 2019, 2020 y 2023, son repetidas de ERP10
-- unidas antes de ALT8d. Aquí no se toca ninguna fila.
-- Solo cambia esa función (misma firma, con respaldo). Se puede pasar dos veces (marca «TRE1»). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1300_3r3336_tre1_traer_no_une_distintas.down.sql

do $tre1$
declare
  c_firma constant text := 'public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)';
  v_def text; v_n int; i int; v_c text[][];
begin
  v_def := pg_get_functiondef(to_regprocedure(c_firma));
  if v_def is null then raise exception 'TRE1: no está %.', c_firma; end if;
  if strpos(v_def, 'TRE1') > 0 then return; end if;   -- ya pasó
  v_c := array[
    -- a · las variables
    array[$a$  v_res jsonb;
begin$a$,
$b$  v_res jsonb;
  -- TRE1 · las de Sumied con su proveedor, n.º y total; las otras de ERP10 iguales (clave y fecha), si se han leído todas; y la que se parece
  v_cands uuid[]; v_vivas text[]; v_fechas date[]; v_mismo_dia text[]; v_todas boolean; v_clave text; v_otra record;
begin$b$],
    -- b · cuál vale para unir
    array[$a$      select i.id into v_ya from public.supplier_invoice i
        left join public.supplier s on s.id = i.supplier_id and s.account_id = i.account_id
       where i.account_id = v_account and i.company_id = p_company and i.status not in ('anulada', 'descartada') and i.discarded_at is null
         and public.conta_clave_numero(i.invoice_number) = public.conta_clave_numero(r->>'factura')
         and round(i.grand_total * 100) = round(v_total * 100)
         and v_nif is not null
         and public._conta_nif_clave(coalesce(s.tax_id, i.issuer_tax_id, i.reading->'factura'->'proveedor'->>'nif')) = v_nif
         -- ALT8d · Si Sumied la creó de OTRA clave de ERP10, es de esa otra: no vale para casar.
         and not exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'recibida'
                           and k.documento_id = i.id and k.como = 'nueva'
                           and not (k.ejercicio = (r->>'ejercicio')::int and k.actividad = (r->>'actividad')::int and k.numero = (r->>'numero')::int))
       order by (i.invoice_date = v_fecha) desc nulls last, i.created_at limit 1;$a$,
$b$      -- TRE1 · Con su signo: un abono no se confunde con su factura (el traído de ERP10 se guarda en positivo, como «credit_note»).
      v_clave := format('%s|%s|%s', (r->>'ejercicio')::int, (r->>'actividad')::int, (r->>'numero')::int);
      v_cands := null; v_vivas := '{}'; v_fechas := '{}'; v_mismo_dia := '{}'; v_todas := coalesce(jsonb_typeof(r->'iguales') = 'array', false);
      if v_nif is not null then
        select array_agg(c.id) into v_cands
          from (select i.id, i.invoice_number, i.supplier_id, i.account_id, i.issuer_tax_id, i.reading from public.supplier_invoice i
                 where i.account_id = v_account and i.company_id = p_company and i.status not in ('anulada', 'descartada') and i.discarded_at is null
                   and round(case when i.doc_kind = 'credit_note' then -abs(i.grand_total) else i.grand_total end, 2) = round(v_total, 2) offset 0) c
          left join public.supplier s on s.id = c.supplier_id and s.account_id = c.account_id
         where public.conta_clave_numero(c.invoice_number) = public.conta_clave_numero(r->>'factura')
           and public._conta_nif_clave(coalesce(s.tax_id, c.issuer_tax_id, c.reading->'factura'->'proveedor'->>'nif')) = v_nif;
      end if;
      if v_cands is not null then
        select coalesce(array_agg(o.clave), '{}'), coalesce(array_agg(o.fecha) filter (where o.fecha is not null), '{}'), coalesce(array_agg(o.clave) filter (where o.fecha = v_fecha), '{}')
          into v_vivas, v_fechas, v_mismo_dia
          from (select x->>'clave' as clave, nullif(x->>'fecha', '')::date as fecha from jsonb_array_elements(case when v_todas then r->'iguales' else '[]'::jsonb end) x
                union all
                select format('%s|%s|%s', x->>'ejercicio', x->>'actividad', x->>'numero'), nullif(x->>'fecha', '')::date from jsonb_array_elements(case when v_todas then '[]'::jsonb else p_recibidas end) x
                 where public._conta_nif_clave(x->>'nif') = v_nif and public.conta_clave_numero(x->>'factura') = public.conta_clave_numero(r->>'factura')
                   and round(nullif(x->>'total', '')::numeric, 2) = round(v_total, 2)) o
         where o.clave is distinct from v_clave;
        -- Las que ERP10 sigue teniendo aunque ya no sean iguales (le han corregido el número, el total o el NIF): no se han renumerado.
        if jsonb_typeof(r->'vivas') = 'array' then v_vivas := v_vivas || array(select jsonb_array_elements_text(r->'vivas')); end if;
      end if;
      select i.id into v_ya from public.supplier_invoice i
       where i.id = any (v_cands)
         -- ALT8d, TRE1 · Si es de OTRA clave de ERP10 (la creó Sumied de ella, o se unió o se vinculó y ERP10 la sigue teniendo), es de esa otra.
         and not exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'recibida' and k.documento_id = i.id
                           and format('%s|%s|%s', k.ejercicio, k.actividad, k.numero) <> v_clave
                           and (k.como = 'nueva' or format('%s|%s|%s', k.ejercicio, k.actividad, k.numero) = any (v_vivas)))
         and not exists (select 1 from public.conta_erp10_vinculo v where v.company_id = p_company and v.doc_id = i.id and v.modo = 'estimacion'
                           and v.clase = 'recibida' and v.estado = 'vinculado' and format('%s|%s|%s', v.ejercicio, v.actividad, v.numero) <> v_clave
                           and format('%s|%s|%s', v.ejercicio, v.actividad, v.numero) = any (v_vivas))
         -- TRE1 · La misma es del mismo año y con 31 días o menos entre las dos fechas; y si otra igual de ERP10 está más cerca, es de esa.
         and extract(year from i.invoice_date) = extract(year from v_fecha) and abs(i.invoice_date - v_fecha) <= 31
         and not exists (select 1 from unnest(v_fechas) f where extract(year from f) = extract(year from i.invoice_date) and abs(f - i.invoice_date) <= 31
                           and abs(f - i.invoice_date) < abs(v_fecha - i.invoice_date))
       order by exists (select 1 from public.conta_erp10_vinculo v where v.company_id = p_company and v.doc_id = i.id and v.modo = 'estimacion'
                          and v.clase = 'recibida' and v.estado = 'vinculado' and format('%s|%s|%s', v.ejercicio, v.actividad, v.numero) = v_clave) desc,
                abs(i.invoice_date - v_fecha), i.created_at limit 1;$b$],
    -- c · la que se parece y no se une: o espera a que alguien la mire, o entra aparte
    array[$a$      -- El proveedor, por su NIF en la cuenta; si no lo hay, se da de alta con el nombre y el NIF de ERP10.
      v_sup := null;$a$,
$b$      -- TRE1 · No se une con ninguna. ¿Hay en Sumied otra con su número, su proveedor y su total? Primero, la que hace esperar.
      select q.* into v_otra from (
        select i.invoice_date as fecha, i.created_at, k.clave, k.como,
               extract(year from i.invoice_date) = extract(year from v_fecha) or abs(i.invoice_date - v_fecha) < 200 as cerca,
               case when k.clave is not null then
                      -- Creada por la traída de una que ERP10 ya no da (solo si se ha leído todo): le han cambiado el número.
                      case when k.como = 'nueva' and v_todas and not (k.clave = any (v_vivas)) and i.not_duplicate_confirmed_at is null and not c.de_otra
                                and extract(year from i.invoice_date) = extract(year from v_fecha) and abs(i.invoice_date - v_fecha) <= 31 then 'renumerada'
                           when k.clave = any (v_mismo_dia) then 'dos veces' end
                    when c.de_otra then null
                    when i.not_duplicate_confirmed_at is not null then 'aparte'
                    when i.invoice_date is null or i.status not in ('aprobada', 'pagada') or extract(year from i.invoice_date) = extract(year from v_fecha)
                         or abs(i.invoice_date - v_fecha) < 200 then 'parece'   -- la ventana de _conta_traida_libros_parecido
                    else 'aparte' end as que
          from public.supplier_invoice i
          -- Es de otra igual que ERP10 también tiene, con su fecha o más cerca de ella.
          cross join lateral (select exists (select 1 from unnest(v_fechas) f where extract(year from f) = extract(year from i.invoice_date) and abs(f - i.invoice_date) <= 31
                                               and abs(f - i.invoice_date) < abs(v_fecha - i.invoice_date)) as de_otra) c
          left join lateral (select x.clave, x.como from (
               select format('%s|%s|%s', e.ejercicio, e.actividad, e.numero) as clave, e.como from public.conta_estimacion_erp10 e
                where e.company_id = p_company and e.tipo = 'recibida' and e.documento_id = i.id
               union all
               select format('%s|%s|%s', v.ejercicio, v.actividad, v.numero), 'vinculada' from public.conta_erp10_vinculo v
                where v.company_id = p_company and v.doc_id = i.id and v.modo = 'estimacion' and v.clase = 'recibida' and v.estado = 'vinculado') x
              where x.como = 'nueva' or not v_todas or x.clave = any (v_vivas) order by x.clave = any (v_vivas) desc limit 1) k on true
         where i.id = any (v_cands)) q
       where q.que is not null
       order by case q.que when 'renumerada' then 1 when 'parece' then 2 when 'dos veces' then 3 else 4 end, q.created_at limit 1;
      if found then
        if v_otra.que in ('renumerada', 'parece') then
          n_mal := n_mal + 1; v_por := public._conta_rec1_contar(v_por, r->>'ejercicio', 'recibidas_no_entran');
          v_avisos := v_avisos || to_jsonb(case when v_otra.que = 'renumerada' then
              format('Recibida %s: Sumied ya la tiene como la n.º %s del %s, que ERP10 ya no da: parece que allí le han cambiado el número. No entra otra vez.',
                v_num, split_part(v_otra.clave, '|', 3), split_part(v_otra.clave, '|', 1))
            else format('Recibida %s: en ERP10 es del %s, y Sumied tiene una con su número, su proveedor y su total, %s. Parece la misma y no entra. Si lo es, ponle en Sumied la fecha de ERP10; si es otra, %s. Después, vuelve a traer.',
                v_num, to_char(v_fecha, 'DD/MM/YYYY'), coalesce('pero del ' || to_char(v_otra.fecha, 'DD/MM/YYYY'), 'sin fecha'),
                case when v_otra.fecha is null then 'ponle la suya' when not v_otra.cerca then 'apruébala con la suya' else 'tiene que estar también en ERP10' end) end);
          continue;
        elsif v_otra.que = 'dos veces' then
          v_avisos := v_avisos || to_jsonb(format('Recibida %s: ERP10 la tiene dos veces (igual que la n.º %s del %s, también la fecha). Entra como allí; mira en ERP10 si sobra una.',
            v_num, split_part(v_otra.clave, '|', 3), split_part(v_otra.clave, '|', 1)));
        else
          v_avisos := v_avisos || to_jsonb(format('Recibida %s: es del %s. Sumied ya tenía otra con su número, su proveedor y su total, del %s: son dos y entra aparte.',
            v_num, to_char(v_fecha, 'DD/MM/YYYY'), coalesce(to_char(v_otra.fecha, 'DD/MM/YYYY'), 'día sin poner')));
        end if;
      end if;

      -- El proveedor, por su NIF en la cuenta; si no lo hay, se da de alta con el nombre y el NIF de ERP10.
      v_sup := null;$b$],
    -- d · «No es repetida» también si la otra es de otra clave de ERP10 por unión o por vínculo, o si una es el abono de la otra
    array[$a$                       or exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'recibida'
                                    and k.documento_id = o.id and k.como = 'nueva')))$a$,
$b$                       or exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = 'recibida'
                                    and k.documento_id = o.id)  -- TRE1 · creada o unida
                       or exists (select 1 from public.conta_erp10_vinculo v where v.company_id = p_company and v.doc_id = o.id and v.modo = 'estimacion'
                                    and v.clase = 'recibida' and v.estado = 'vinculado')
                       or (o.doc_kind = 'credit_note' or o.grand_total < 0) <> (v_total < 0)))$b$]
  ];
  for i in 1 .. array_length(v_c, 1) loop
    v_n := (length(v_def) - length(replace(v_def, v_c[i][1], ''))) / length(v_c[i][1]);
    if v_n <> 1 then raise exception 'TRE1: el trozo % sale % veces, y era 1: no se toca.', i, v_n; end if;
    v_def := replace(v_def, v_c[i][1], v_c[i][2]);
  end loop;
  perform public._respaldar_funcion(c_firma, '20261223T1300_3r3336_tre1_traer_no_une_distintas');
  execute v_def;
end $tre1$;

do $$ begin
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'TRE1') = 0 then
    raise exception 'TRE1: conta_estimacion_traer_erp10 no ha quedado cambiada.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'conta_estimacion_traer_erp10') <> 1 then
    raise exception 'TRE1: hay una sobrecarga de conta_estimacion_traer_erp10.';
  end if;
end $$;
