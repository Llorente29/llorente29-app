-- supabase/migrations/20261219T2300_eeix5d_cuo1_igualar_cuotas.sql
--
-- CUO1 · «Igualar a GoCardless» desde «Lo que se cobrará en el mes» (Julio, 19/12: «la cifra a cobrar es la de GoCardless, al céntimo»).
-- AÑADE una función de persona: conta_cobro_igualar_cuotas(empresa, mes, cambios). No cambia ni borra nada existente; no toca ninguna fila
-- al aplicarse: solo cuando una persona administradora o encargada confirma en pantalla.
--   · Cada cambio es { linea, importe, gc_cent }: la BASE nueva de la cuota (conta_linea.importe_propio) y lo que la pantalla vio de GoCardless.
--   · La función RELEE GoCardless: la cuota tiene que estar atada a una suscripción activa que cobra en ese mes, y su próximo importe tiene que ser
--     exactamente gc_cent. Si GoCardless cambió desde que la persona miró la pantalla, no se cambia NADA (todo o nada, una sola transacción).
--   · No toca una cuota de una ficha con nota de cargo con número o en curso ese mes (primero se anula la nota), ni por trabajador ni por uso.
--   · Lo apunta el disparador de siempre (conta_gestoria_cambio: quién, cuándo, antes y después) y devuelve la frase con contenido (regla 8).
-- El cálculo de la base (IVA y retención línea a línea) lo comprueba la pantalla recalculando con el cálculo del cobro antes de ofrecer el botón.
create or replace function public.conta_cobro_igualar_cuotas(p_company uuid, p_mes text, p_cambios jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_ini date; v_fin date; v_x jsonb; v_l public.conta_linea; v_gc numeric; v_n int := 0; v_total bigint := 0; v_quien text;
  v_importe numeric; v_gc_cent bigint; v_nombre text; v_fecha date; v_estado text;
  v_f jsonb; v_emp jsonb; v_iva numeric; v_ret numeric; v_con_iva boolean; v_base bigint; v_vistas uuid[] := '{}'; v_id uuid;
begin
  v_cuenta := public._conta_gestoria_puede(p_company);
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'array' or jsonb_array_length(p_cambios) = 0 then raise exception 'No hay ninguna cuota que igualar.' using errcode = '22023'; end if;
  if jsonb_array_length(p_cambios) > 500 then raise exception 'Son demasiadas cuotas de una vez (máximo 500).' using errcode = '22023'; end if;
  v_ini := to_date(p_mes || '-01', 'YYYY-MM-DD');
  v_fin := (v_ini + interval '1 month - 1 day')::date;
  v_quien := coalesce(public.conta_nombre_actor(), 'Sumied');
  -- Nadie prepara ni numera el cobro de esta empresa y mes mientras se igualan las cuotas.
  perform pg_advisory_xact_lock(hashtextextended('cobro:' || p_company::text || ':' || p_mes, 0));
  v_f := public._conta_fiscal_del_cobro(v_cuenta);
  select e into v_emp from jsonb_array_elements(coalesce(v_f->'empresas', '[]'::jsonb)) e where (e->>'company_id')::uuid = p_company;
  v_con_iva := coalesce((v_emp->>'precios_con_iva')::boolean, true);
  v_iva := case when v_con_iva then 0 else coalesce((v_emp->>'iva_pct')::numeric, 21) end;
  for v_x in select * from jsonb_array_elements(p_cambios) loop
    v_importe := round((v_x->>'importe')::numeric, 2);
    v_gc_cent := (v_x->>'gc_cent')::bigint;
    if v_importe is null or v_importe < 0 or v_gc_cent is null then raise exception 'Falta el importe o lo de GoCardless en una cuota.' using errcode = '22023'; end if;
    v_id := (v_x->>'linea')::uuid;
    if v_id = any (v_vistas) then raise exception 'Una cuota viene dos veces en la lista.' using errcode = '22023'; end if;
    v_vistas := v_vistas || v_id;
    select * into v_l from public.conta_linea where id = v_id and account_id = v_cuenta and company_id = p_company for update;
    if v_l.id is null then raise exception 'Una de las cuotas no es de esta empresa.' using errcode = 'P0002'; end if;
    select name into v_nombre from public.party where id = v_l.party_id and account_id = v_cuenta;
    if v_l.tipo <> 'cuota' or v_l.desde > v_fin or (v_l.hasta is not null and v_l.hasta < v_ini) then
      raise exception 'La cuota de % no está viva en %.', coalesce(v_nombre, '—'), public._conta_cobro_mes_texto(p_mes) using errcode = 'P0001';
    end if;
    if v_l.empleado_nombre is not null or v_l.periodo = 'unidad' then
      raise exception 'La cuota de % va por trabajador o por uso: no se iguala con un solo importe.', coalesce(v_nombre, '—') using errcode = 'P0001';
    end if;
    -- GoCardless, releído ahora: la suscripción de la cuota, activa y con su cobro en el mes, por EXACTAMENTE lo que vio la persona.
    select s.proximo_cobro_importe, s.proximo_cobro_fecha, s.estado into v_gc, v_fecha, v_estado
      from public.conta_gc_suscripcion s where s.company_id = p_company and s.account_id = v_cuenta and s.gc_id = v_l.suscripcion_gc_id;
    if v_l.suscripcion_gc_id is null or v_estado is distinct from 'active' or v_fecha is null or v_fecha < v_ini or v_fecha > v_fin or v_gc is null then
      raise exception 'La cuota de % no cobra en % en GoCardless: vuelve a abrir la pantalla.', coalesce(v_nombre, '—'), public._conta_cobro_mes_texto(p_mes) using errcode = 'P0001';
    end if;
    if round(v_gc * 100) <> v_gc_cent then
      raise exception 'GoCardless ha cambiado lo de % (ahora % €, no %): no se ha cambiado nada; vuelve a abrir la pantalla.',
        coalesce(v_nombre, '—'), v_gc, round(v_gc_cent / 100.0, 2) using errcode = 'P0001';
    end if;
    -- La línea tiene que estar como la vio la persona (si alguien cambió su importe propio mientras tanto, no se pisa).
    if (v_x->>'antes') is not null and v_l.importe_propio is distinct from round((v_x->>'antes')::numeric, 2) or (v_x->>'antes') is null and v_l.importe_propio is not null then
      raise exception 'La cuota de % ha cambiado desde que abriste la pantalla: no se ha cambiado nada; vuelve a abrirla.', coalesce(v_nombre, '—') using errcode = 'P0001';
    end if;
    -- La base tiene que dar EXACTAMENTE lo de GoCardless con el IVA y la retención de la ficha, línea a línea (como el cobro).
    v_ret := case when v_con_iva or coalesce((v_emp->>'retiene_por_cliente')::boolean, false) is not true
                       or exists (select 1 from jsonb_array_elements_text(coalesce(v_f->'servicios_sin_retencion', '[]'::jsonb)) z where z = v_l.servicio_id::text) then 0
                  else coalesce((select (r->>'pct')::numeric from jsonb_array_elements(coalesce(v_f->'retienen', '[]'::jsonb)) r where (r->>'party_id')::uuid = v_l.party_id limit 1), 0) end;
    v_base := round(v_importe * 100);
    if v_base + round(v_base * v_iva / 100) - round(v_base * v_ret / 100) <> v_gc_cent then
      raise exception 'La base de la cuota de % no da lo de GoCardless con su IVA y su retención: no se ha cambiado nada.', coalesce(v_nombre, '—') using errcode = 'P0001';
    end if;
    perform 1 from public.conta_recibo r where r.company_id = p_company and r.mes = p_mes and r.party_id = v_l.party_id for update;
    if exists (select 1 from public.conta_recibo r where r.company_id = p_company and r.mes = p_mes and r.party_id = v_l.party_id
                 and ((r.numero is not null and r.estado <> 'cancelado') or r.estado not in ('preparado', 'cancelado', 'retrocedido'))) then
      raise exception '% ya tiene una nota con número o en curso en %: anúlala antes de cambiar su cuota.', coalesce(v_nombre, '—'), public._conta_cobro_mes_texto(p_mes) using errcode = 'P0001';
    end if;
    update public.conta_linea set importe_propio = v_importe, updated_at = now(), updated_by_name = v_quien where id = v_l.id;
    v_n := v_n + 1; v_total := v_total + v_gc_cent;
  end loop;
  -- Las notas solo preparadas (sin número) de esas fichas se rehacen al volver a preparar el cobro: la preparada con el importe viejo no vale.
  delete from public.conta_recibo r where r.company_id = p_company and r.mes = p_mes and r.numero is null and r.estado = 'preparado'
     and r.party_id in (select l.party_id from public.conta_linea l where l.id in (select (e->>'linea')::uuid from jsonb_array_elements(p_cambios) e));
  return jsonb_build_object('cuotas', v_n, 'gc_cent', v_total,
    'frase', format('Igualadas %s cuota%s: Sumied = GoCardless, %s €. Si el cobro de %s ya estaba preparado, vuelve a prepararlo.',
                    v_n, case when v_n = 1 then '' else 's' end, regexp_replace(replace(to_char(v_total / 100.0, 'FM999999999990.00'), '.', ','), '(\d)(?=(\d{3})+,)', '\1.', 'g'), public._conta_cobro_mes_texto(p_mes)));
end $$;
revoke all on function public.conta_cobro_igualar_cuotas(uuid, text, jsonb) from public, anon;
grant execute on function public.conta_cobro_igualar_cuotas(uuid, text, jsonb) to authenticated, service_role;
comment on function public.conta_cobro_igualar_cuotas(uuid, text, jsonb) is
  'CUO1 · Pone la base (importe_propio) de cuotas vivas del mes para que Sumied cobre lo mismo que GoCardless, al céntimo. Releé GoCardless y no cambia nada si difiere. Persona administradora o encargada.';
