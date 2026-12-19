-- supabase/migrations/20261219T1902_bhjtkx_cb6_tres_titulares_correo.sql
--
-- CB6 · tanda de datos 3 de 4 del cobro de Anny (Julio, «OK» 19/12/2026 18:07; plan CB1–CB5, «confirmar 3 titulares»).
-- Tres fichas de persona (948ba2a1, b77262ec y e17f01b3) no tuvieron factura en diciembre: en enero
-- se les factura por primera vez, a su nombre, y el cliente de GoCardless que las paga está atado a su propia ficha (comprobaciones 2 y 3 en verde).
-- Lo único que las frena es que su ficha no tiene correo para la factura. Confirmar el titular = que la factura de enero salga a su nombre y vaya al
-- correo que ellas mismas dieron a GoCardless: conta_cobro_usar_correo_gc (ya fusionada; no pisa un correo puesto). La nota «No hay una factura
-- anterior de su pagador» seguirá como aviso, porque es verdad: es la primera.
-- Nada va a clientes. No crea ni cambia ningún objeto.
--
-- LA GUARDA: las tres, sin correo, atadas a su propio pagador, o no se cambia nada.
--
-- cambia: public.customer_fiscal · prueba: supabase/staging/sql/20261219_cb6_datos_cobro_prueba.sql
do $$
declare
  v_emp constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';  -- Anny
  v_p   uuid; v_n int := 0; v_r jsonb;
begin
  if not exists (select 1 from public.company where id = v_emp) then raise notice 'CB6: esta base no tiene a Anny; no se cambia nada.'; return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  foreach v_p in array array['948ba2a1-dccf-4a1e-a0a9-ef75c88c9b19', 'b77262ec-c913-4046-8f23-0827b75179c3', 'e17f01b3-b414-48b7-8c82-0e4d8e3f1b76']::uuid[] loop
    if exists (select 1 from public.customer_fiscal cf where cf.party_id = v_p and nullif(btrim(coalesce(cf.email, '')), '') is not null) then
      raise exception 'CB6/3: la ficha % ya tiene correo. No se cambia nada.', v_p;
    end if;
    if not exists (select 1 from public._conta_cobro_cuotas_vivas(v_emp, v_p, '2027-01') c where c.en_party = v_p and c.gc_party = v_p and c.enlace = 'atado') then
      raise exception 'CB6/3: la ficha % no está atada a su propio pagador. No se cambia nada.', v_p;
    end if;
    v_r := public.conta_cobro_usar_correo_gc(v_emp, v_p, '2027-01');
    v_n := v_n + 1;
    raise notice 'CB6/3: %', v_r->>'frase';
  end loop;
  if v_n <> 3 then raise exception 'CB6/3: tenían que ser 3 y son %.', v_n; end if;
end $$;
