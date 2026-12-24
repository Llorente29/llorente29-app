-- NOT2 · El buzón, en Despacho › Clientes para los perfiles con límites.
do $$
declare v_mal text;
begin
  if (select count(*) from public.conta_acceso_regla where orden = 52 and modulo = 'despacho' and apartado = 'clientes') <> 1 then
    raise exception 'NOT2: falta la regla 52';
  end if;
  select string_agg(r.recurso, ', ') into v_mal from public.conta_acceso_recurso r
   where r.recurso ~ '^(conta_cyn|conta_msnotifica)_' and r.origen = 'regla' and (r.modulo, r.apartado) is distinct from ('despacho', 'clientes');
  if v_mal is not null then raise exception 'NOT2: siguen fuera de Clientes: %', v_mal; end if;
  if (select count(*) from public.conta_acceso_recurso where tipo = 'rpc'
       and recurso in ('conta_cyn_buzon', 'conta_cyn_apuntar', 'conta_cyn_poner_plazo', 'conta_cyn_asignar', 'conta_cyn_archivar')) <> 5 then
    raise exception 'NOT2: alguna función del buzón no está clasificada';
  end if;
  raise notice 'PRUEBA NOT2: bien';
end $$;
