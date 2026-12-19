-- QF2c · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0015 añade una columna vacía y una función, y cambia el despertar: no se
-- mueve ninguna fila existente. Se mide, por cuenta (regla 9), lo que la puerta mira: las llaves de la emisión sola (siguen apagadas).
select 'cuenta ' || s.account_id || ' · llaves de la emisión sola encendidas' as clave, count(*) filter (where s.emitir or s.enviar)::text as valor
  -- quieta: conta_qbo_solo solo la escribe Julio a mano (sin política de escritura ni proceso que la toque); una fila por empresa.
  from public.conta_qbo_solo s group by s.account_id order by 1;
