# Ficha v4 · esqueleto (PR #1341) frente a la maqueta C v4.2 · tras la ronda 3

`comparar-*.png`: la vista real al lado de la misma vista de la maqueta (`ficha_v4_maqueta.html?d=c42`, en e410cb3a).
Las reales salen de la e2e 50494745030 (staging, commit d285a44c). Usan los clientes inventados de
`seed_ficha_v4_staging.sql` y se abren desde la lista de Clientes. Ninguna lleva el aviso «NIF copiado». Las `real-*` y las
`maqueta-*` van también sueltas.

## Notas
- El anillo de foco de «Tareas (N)» en el móvil lo ponía la e2e, que cierra el panel con Esc: es foco de teclado, y Chrome
  lo marca con :focus-visible. Al tocar con el dedo no sale. La prueba quita el foco antes de la foto.
- A 1366, «1 vencido» queda justo al borde de su casilla. Si hace falta, se baja a 10,5 px en el PR 2.

## Diferencias que quedan (casi todas, del PR 2)
- Los datos del cliente no son los de la maqueta:
  - salen 2 avisos de certificados en vez de 7;
  - las cuotas y la deuda son las que dejó en staging la primera versión de la semilla;
  - «Al mes» sale de lo contratado («contrato» y, en el tooltip, «Según contrato»).
- El suspendido sale con 0 € de deuda: `conta_clientes_suspendidos` la calcula de los recibos de hoy. La banda y «Debe»
  cuadran.
- Para el PR 2:
  - el escritor plegado;
  - los filtros nuevos de Actividad;
  - el bloque «Tareas»;
  - la regla (a), con posponer y «N más»;
  - la frase del suspendido;
  - la cabecera mínima;
  - el «¿A quién?» de WhatsApp.
- La base no guarda el canal preferido, el CNAE, el IVA ni la retención.
- El avatar del cliente va en su color lleno.
