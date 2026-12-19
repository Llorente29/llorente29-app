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
begin
  v_cuenta := public._conta_gestoria_puede(p_company);
  if p_mes is null or p_mes !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'El mes tiene que ser AAAA-MM.' using errcode = '22023'; end if;
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'array' or jsonb_array_length(p_cambios) = 0 then raise exception 'No hay ninguna cuota que igualar.' using errcode = '22023'; end if;
  if jsonb_array_length(p_cambios) > 500 then raise exception 'Son demasiadas cuotas de una vez (máximo 500).' using errcode = '22023'; end if;
  v_ini := to_date(p_mes || '-01', 'YYYY-MM-DD');
  v_fin := (v_ini + interval '1 month - 1 day')::date;
  v_quien := coalesce(public.conta_nombre_actor(), 'Sumied');
  for v_x in select * from jsonb_array_elements(p_cambios) loop
    v_importe := round((v_x->>'importe')::numeric, 2);
    v_gc_cent := (v_x->>'gc_cent')::bigint;
    if v_importe is null or v_importe < 0 or v_gc_cent is null then raise exception 'Falta el importe o lo de GoCardless en una cuota.' using errcode = '22023'; end if;
    select * into v_l from public.conta_linea where id = (v_x->>'linea')::uuid and account_id = v_cuenta and company_id = p_company for update;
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
    if exists (select 1 from public.conta_recibo r where r.company_id = p_company and r.mes = p_mes and r.party_id = v_l.party_id
                 and (r.numero is not null or r.estado not in ('preparado', 'cancelado', 'retrocedido'))) then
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
