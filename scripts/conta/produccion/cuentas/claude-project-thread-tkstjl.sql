-- M131d2 · El 131 presentado fuera · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade dos funciones: no se mueve ningún dato. Se mide, por cuenta (regla 9), cuántas filas de 131 hay ya en conta_modelo_fraccionado.
select clave, valor from (
  select 1 o, 'cuenta ' || m.account_id || ' · modelos 131 guardados' clave, count(*)::text valor
    from public.conta_modelo_fraccionado m where m.modelo = '131' group by m.account_id
  -- quieta: los 131 solo se guardan desde la pantalla del modelo 131 o desde esta tanda, nunca de madrugada ni durante el ensayo
  union all
  select 2, 'todas las cuentas · modelos 131 guardados', count(*)::text from public.conta_modelo_fraccionado where modelo = '131'
  -- quieta: los 131 solo se guardan desde la pantalla del modelo 131 o desde esta tanda, nunca de madrugada ni durante el ensayo
) x order by o, clave;
