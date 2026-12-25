-- supabase/vuelta-atras/20261225T1030_em4x7z_fx25_qbo_direcciones_y_conceptos.down.sql
--
-- Vuelta atrás de la 1030 (FX25): fuera los dos conceptos, el número de B y los datos que se pusieron en las dos fichas, con su historial. Solo devuelve
-- las columnas que escribió la tanda. Si alguien las ha cambiado después, si uno de los dos cargos ya está apuntado o facturado, o si una de las dos
-- fichas ya tiene algo apuntado o facturado desde entonces, para y no deshace nada.
-- sin prueba con datos: staging no tiene a QBO y la vuelta atrás sale sin hacer nada; se ensayó en local con filas inventadas.
set local lock_timeout = '20s';
do $$
declare v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_n int; v_lote uuid; v_b uuid; v_cod int; v_at timestamptz;
        v_desde timestamptz;
begin
  if to_regclass('public.conta_fx25_respaldo') is null then return; end if;
  if not exists (select 1 from public.conta_fx25_respaldo) then drop table public.conta_fx25_respaldo; return; end if;
  select clave::uuid, (fila ->> 'party_id')::uuid, (fila ->> 'codigo')::int into v_lote, v_b, v_cod from public.conta_fx25_respaldo where tabla = 'conta_cliente_numeracion';

  -- Lo mismo que cierra «Facturar el mes» al apuntar, y las filas que se devuelven.
  perform pg_advisory_xact_lock(hashtextextended('conta_f3_apuntar:' || v_qbo::text || ':2027-01', 0));
  perform 1 from public.customer_fiscal f join public.conta_fx25_respaldo r on r.momento = 'antes' and r.tabla = 'customer_fiscal' and r.clave = f.party_id::text for update of f;
  perform 1 from public.conta_cegid_concepto_elegido e join public.conta_fx25_respaldo r on r.tabla = 'conta_cegid_concepto_elegido' and r.clave = e.id::text for update of e;

  -- Nada de esto se ha usado ya en una factura.
  select min(guardado_at) into v_desde from public.conta_fx25_respaldo;
  if exists (select 1 from public.conta_fx25_respaldo r where r.tabla = 'conta_cegid_concepto_elegido'
              and (exists (select 1 from public._conta_f3_vivas(v_qbo, r.fila ->> 'gc_id')) or public._conta_f3_emitida(v_qbo, r.fila ->> 'gc_id') is not null))
     or exists (select 1 from public.conta_fx25_respaldo r join public.conta_cobro_cliente k on k.company_id = v_qbo and k.party_id::text = r.clave
                 where r.momento = 'antes' and r.tabla = 'customer_fiscal'
                   and (exists (select 1 from public.conta_cegid_incidencia i where i.company_id = v_qbo and i.cliente = k.codigo_cliente and i.estado in ('mandando', 'mandada', 'facturada')
                                 and coalesce(i.mandada_at, 'infinity'::timestamptz) >= v_desde)
                        or exists (select 1 from public.customer_invoice c where c.company_id = v_qbo and c.party_id = k.party_id and c.created_at >= v_desde))) then
    raise exception 'fx25 · vuelta atrás: uno de los dos cargos o una de las dos fichas ya está en una factura; no se deshace nada.';
  end if;

  -- Nadie ha cambiado después lo que se va a devolver.
  select count(*) into v_n from public.customer_fiscal f join public.conta_fx25_respaldo r on r.momento = 'despues' and r.tabla = 'customer_fiscal' and r.clave = f.party_id::text
   where (f.fiscal_street, f.fiscal_postal_code, f.fiscal_city, f.fiscal_province, f.email, f.ciudad_confirmada_at, f.ciudad_confirmada_por)
         is not distinct from (r.fila ->> 'fiscal_street', r.fila ->> 'fiscal_postal_code', r.fila ->> 'fiscal_city', r.fila ->> 'fiscal_province', r.fila ->> 'email',
                                  (r.fila ->> 'ciudad_confirmada_at')::timestamptz, r.fila ->> 'ciudad_confirmada_por');
  if v_n <> 2 then raise exception 'fx25 · vuelta atrás: alguien ha cambiado después una de las dos fichas; no se deshace nada.'; end if;
  select count(*) into v_n from public.conta_cegid_concepto_elegido e join public.conta_fx25_respaldo r on r.tabla = 'conta_cegid_concepto_elegido' and r.clave = e.id::text
   where e.concepto = r.fila ->> 'concepto' and e.texto_factura is not distinct from r.fila ->> 'texto_factura';
  if v_n <> 2 then raise exception 'fx25 · vuelta atrás: alguien ha cambiado después uno de los dos conceptos; no se deshace nada.'; end if;
  perform pg_advisory_xact_lock(hashtext('conta_cobro_codigo:' || v_qbo::text));
  select n.at into v_at from public.conta_cliente_numeracion n where n.company_id = v_qbo and n.lote = v_lote and n.party_id = v_b and n.codigo = v_cod and n.deshecho_at is null;
  if v_at is null or not exists (select 1 from public.conta_cobro_cliente where company_id = v_qbo and party_id = v_b and codigo_cliente = v_cod)
     or public._conta_cliente_numero_usado(v_qbo, v_b, v_cod, v_at) then
    raise exception 'fx25 · vuelta atrás: el número de B ha cambiado o ya se usa; no se deshace nada.';
  end if;

  delete from public.conta_cegid_concepto_elegido e using public.conta_fx25_respaldo r where r.tabla = 'conta_cegid_concepto_elegido' and r.clave = e.id::text;
  update public.conta_cobro_cliente set codigo_cliente = null, updated_at = now(), updated_by_name = 'FX25 · vuelta atrás' where company_id = v_qbo and party_id = v_b and codigo_cliente = v_cod;
  delete from public.conta_cliente_numeracion where company_id = v_qbo and lote = v_lote;
  update public.customer_fiscal f
     set fiscal_street = r.fila ->> 'fiscal_street', fiscal_postal_code = r.fila ->> 'fiscal_postal_code', fiscal_city = r.fila ->> 'fiscal_city', fiscal_province = r.fila ->> 'fiscal_province',
         email = r.fila ->> 'email', ciudad_confirmada_at = (r.fila ->> 'ciudad_confirmada_at')::timestamptz, ciudad_confirmada_por = r.fila ->> 'ciudad_confirmada_por'
    from public.conta_fx25_respaldo r where r.momento = 'antes' and r.tabla = 'customer_fiscal' and r.clave = f.party_id::text;
  delete from public.conta_cliente_dato_cambio where company_id = v_qbo and lote = v_lote;
  drop table public.conta_fx25_respaldo;
end $$;
