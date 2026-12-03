-- supabase/vuelta-atras/20261209T0500_a20e_fichas_1273_1274.down.sql
--
-- Vuelta atrás de la 0500 (A20e): todo como estaba (salvo el updated_at de las filas del 1273 y del 542, que pone su
-- disparador). La fila de customer_fiscal del 1273 con su nombre fiscal y su dirección de antes, y la del 542 con su nombre
-- fiscal de antes, y fuera sus apuntes de conta_cliente_dato_cambio; el cobro de 338,80 € del 16/11 como estaba; fuera la ficha
-- del 1274 (su ficha de cobro en QBO, su apunte de «Atar», su customer_fiscal, su rol de cliente y la party); y fuera el respaldo.
-- PARA, diciendo qué, si las líneas del cobro ya se retiraron de Cegid o se facturaron, si ya hay una factura o una subcuenta de la ficha del 1274, si
-- alguien la ha atado a otra cosa o la usa otro cobro, o si la ficha del 1273 o la del 542 ya no son las que dejó la 0500. Sin
-- la empresa de QBO, solo quita el respaldo.

do $vuelta$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'QBO vía Julio (03/12, A20e)';
  v_p1273 constant uuid := 'e9619c04-e050-4406-be2c-8cb36a4cf7a5';
  v_p1274 constant uuid := 'eef3d40b-c1c2-4573-b426-556ab0ddf536';
  v_p542  constant uuid := '69d555fa-a0b3-4858-86f8-9c485c15713d';
  v_clave constant text := 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b';
  v_mov   constant uuid := '1d892b74-cfa9-4fea-b8f1-6174d9c6c99b';
  v_f jsonb; v_f5 jsonb; v_b jsonb; v_lote uuid; v_n int; v_n5 int; v_d int; v_c int; v_p int;
begin
  if exists (select 1 from public.company where id = v_e) and exists (select 1 from public.conta_respaldo_a20e) then
    select antes into v_f from public.conta_respaldo_a20e where tabla = 'customer_fiscal' and fila = v_p1273::text;
    select antes into v_f5 from public.conta_respaldo_a20e where tabla = 'customer_fiscal' and fila = v_p542::text;
    select antes into v_b from public.conta_respaldo_a20e where tabla = 'conta_banco_cobro' and fila = v_mov::text;
    select fila::uuid into v_lote from public.conta_respaldo_a20e where tabla = 'lote';
    if v_f is null or v_f5 is null or v_b is null or v_lote is null
       or not exists (select 1 from public.conta_respaldo_a20e where tabla = 'party' and fila = v_p1274::text) then
      raise exception 'A20e · 0500 vuelta atrás: falta algo del respaldo: PARA.';
    end if;
    -- Sus líneas mandadas a Cegid (las del 03/12, de antes de la 0500) no dependen de la ficha del cobro; pero si ya se
    -- retiraron para emitir o se facturaron, la emisión está en marcha: no se deshace nada.
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (estado = 'facturada' or retirada_at is not null)
                 and (origen_clave = v_clave or gc_cobro_id like v_clave || '%' or movement_id = v_mov)) then
      raise exception 'A20e · 0500 vuelta atrás: las líneas del cobro % ya se retiraron de Cegid o se facturaron (la emisión está en marcha): PARA.', v_clave;
    end if;
    if exists (select 1 from public.customer_invoice where party_id = v_p1274)
       or exists (select 1 from public.conta_factura_sumied_emitida where company_id = v_e and cliente = 1274)
       or exists (select 1 from public.company_account_link where entity = 'customer' and entity_id = v_p1274::text) then
      raise exception 'A20e · 0500 vuelta atrás: la ficha del 1274 ya tiene factura o subcuenta: no se borra. PARA.';
    end if;
    if exists (select 1 from public.conta_cobro_cliente where party_id = v_p1274 and not (company_id = v_e and codigo_cliente = 1274))
       or exists (select 1 from public.conta_banco_cobro where (party_id = v_p1274 or decidido_party = v_p1274) and movement_id <> v_mov)
       or exists (select 1 from public.conta_cegid_atado where party_id = v_p1274 and quien is distinct from v_quien) then
      raise exception 'A20e · 0500 vuelta atrás: la ficha del 1274 ya se usa en otra cosa (otra ficha de cobro, otro cobro u otro «Atar»): PARA.';
    end if;
    if not exists (select 1 from public.conta_banco_cobro where company_id = v_e and movement_id = v_mov and decidido_party = v_p1274 and decidido_nombre = v_quien) then
      raise exception 'A20e · 0500 vuelta atrás: el cobro % ya no es el que dejó la 0500: no se pisa. PARA.', v_clave;
    end if;
    if exists (select 1 from public.conta_cliente_dato_cambio where party_id in (v_p1273, v_p542) and hecho_at > (select min(at) from public.conta_respaldo_a20e)
                 and lote is distinct from v_lote)
       or not exists (select 1 from public.customer_fiscal where party_id = v_p1273 and ciudad_confirmada_por = v_quien) then
      raise exception 'A20e · 0500 vuelta atrás: la ficha del 1273 o la del 542 ya no son las que dejó la 0500 (alguien las ha cambiado después): no se pisa. PARA.';
    end if;

    -- El cobro, como estaba.
    update public.conta_banco_cobro b set
        party_id = (v_b->>'party_id')::uuid, estado = v_b->>'estado', porque = v_b->>'porque', recargo = (v_b->>'recargo')::numeric, cobro = (v_b->>'cobro')::numeric,
        decidido_party = (v_b->>'decidido_party')::uuid, decidido_ninguno = (v_b->>'decidido_ninguno')::boolean, decidido_por = (v_b->>'decidido_por')::uuid,
        decidido_nombre = v_b->>'decidido_nombre', decidido_en = (v_b->>'decidido_en')::timestamptz
     where b.company_id = v_e and b.movement_id = v_mov;
    get diagnostics v_c = row_count;
    -- La ficha del 1274, fuera entera.
    delete from public.conta_cegid_atado where company_id = v_e and party_id = v_p1274 and codigo = 1274 and quien = v_quien;
    delete from public.conta_cobro_cliente where company_id = v_e and party_id = v_p1274 and codigo_cliente = 1274;
    delete from public.customer_fiscal where party_id = v_p1274;
    delete from public.party_role where party_id = v_p1274;
    delete from public.party where id = v_p1274;
    get diagnostics v_p = row_count;
    -- Las filas del 1273 y del 542, como estaban; fuera sus apuntes.
    delete from public.conta_cliente_dato_cambio where lote = v_lote and party_id in (v_p1273, v_p542) and hecho_por_nombre = v_quien;
    get diagnostics v_d = row_count;
    update public.customer_fiscal set legal_name = v_f->>'legal_name',
        fiscal_street = v_f->>'fiscal_street', fiscal_postal_code = v_f->>'fiscal_postal_code', fiscal_city = v_f->>'fiscal_city',
        fiscal_province = v_f->>'fiscal_province', ciudad_confirmada_at = (v_f->>'ciudad_confirmada_at')::timestamptz,
        ciudad_confirmada_por = v_f->>'ciudad_confirmada_por'
     where party_id = v_p1273;
    get diagnostics v_n = row_count;
    update public.customer_fiscal set legal_name = v_f5->>'legal_name' where party_id = v_p542;
    get diagnostics v_n5 = row_count;
    -- (updated_at queda con la hora de la vuelta atrás: lo pone el disparador de la tabla.)
    raise notice 'A20e · 0500 vuelta atrás: % cobro como estaba, % ficha del 1274 fuera, % fila del 1273 y % del 542 como estaban, % apuntes fuera.', v_c, v_p, v_n, v_n5, v_d;
  end if;
end $vuelta$;
drop table if exists public.conta_respaldo_a20e;
