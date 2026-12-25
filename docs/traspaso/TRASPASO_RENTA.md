# Traspaso — Módulo de Renta (IRPF) de Sumied (estado a 24/12/2026)

Autosuficiente. Repo `Llorente29/llorente29-app`; manda `CLAUDE.md` (reglas T/C; detalle en `docs/reglas_completas.md`). Usuario: **Julio** (tutear, español, corto).

## Qué es y para qué
Módulo de **Renta aparte** del CRM (usa embudos, fichas y tareas del CRM como cualquier módulo) para la **campaña de abril de 2027**: QBO hace 300–500 rentas a mano. Código: `src/modules/conta/renta/` (motor en `motor/`), tablas `conta_renta_*`, ramas `renta/…`. Cobro por la facturación existente (sin facturas sueltas). Multi-despacho: nada a medida de QBO.
Listón de Julio: **«tiene que estar completo, no puede quedar una declaración que no se pueda hacer»; ser mejor que los líderes** (Renta WEB de la AEAT y software del mercado). Validar **al céntimo** contra Renta WEB.

## Plan para abril de 2027 (Julio, 24/12: «Todas en Sumied, Renta WEB de apoyo»)
Las 7 entregas: https://claude.ai/artifact/1B9W8HuSVHNL9gbRDJFibY. **Entrega 1, la mesa de rentas (REN3), hecha:** `src/modules/conta/renta/mesa/`, en `/conta/renta`; los ejemplos pasan a `/conta/renta/ejemplos`.
- Base: `20261224T0600_e3x0ma_ren3_mesa_de_rentas.sql`. Entra el administrador del CRM o quien tenga el área «Renta» en Equipo (`conta_renta_puedo` y una política restrictiva por tabla). Cada declaración tiene su ficha en el embudo `renta` del CRM: de ella cuelgan tareas y conversación. En la ficha no va ningún importe.
- El motor solo tiene Madrid: con otra comunidad la mesa avisa de que va en Renta WEB. **Entrega 2: que el cálculo se niegue, no que calle.**
- La familia se escribe a mano. Siguiente: leerla de la renta del año anterior (PDF) y un formulario del CRM ya relleno para que el cliente confirme.

## Estado: motor de cálculo (todo fusionado y en producción)
Validación: **50/50 rentas reales al céntimo, ~4.992 casillas; conjuntas 510/510**. Muestra de 60 PDF de Bitrix (casillas sin datos personales) en `/mnt/project-files/renta_muestra/` (LEEME.md). Las ~357 restantes se leen en **febrero**.
- Paso 1a #1102: trabajo, actividades directa, capital mobiliario simple, escala, Madrid, SMI (parámetros 2025 con cita en `parametros2025.ts`). #1103: tablas `conta_renta_*` (casilla, declaracion, persona, dato, inmueble, valor_operacion, arrastre, calculo inmutable, caso_prueba).
- 1b: mínimos por descendientes/ascendientes (#1104), imputación inmobiliaria (#1107), alquileres (#1110), ganancias por transmisión (#1111). 1c: maternidad/guardería/cuidado ascendientes Madrid (#1113).
- Orden acordado 11/12 («plan completo»): 1 vivienda habitual transitoria (#1123 ✔) · 2 planes de pensiones (#1124 ✔) · 3 conjunta vs individual con propuesta (#1193 ✔) · 4 trabajo irregular, varias actividades, conjunta con dos autónomos (#1195 ✔).

## PENDIENTE, en este orden (un PR por paso, validado contra la muestra y casos inventados)
5. **Ganancias especiales:** abatimiento pre-1994, reinversión en vivienda, exención >65, ganancias no derivadas de transmisión (premios, subvenciones): **hechas las que suman (REN9)**; las pérdidas de la base general se compensan (art. 48, REN10). *(No empezado; Julio pidió bajar consumo el 14/12: empezar cuando él lo diga.)*
   Rezagados del paso 4: conjunta con actividad normal + simplificada; deducción del SMI en conjunta.
6. **Hecho (REN8, 24/12):** discapacidad (mínimos 0517/0518) y art. 81 bis (0623, 0636, 0660, con sus abonos 0624, 0637, 0661). Los pares estatal/Madrid salen como en Renta WEB. La del cónyuge con discapacidad (0248) y la del monoparental con dos hijos (0662, antes iba mal a la 0660), en REN10. El título de familia numerosa se apunta en «Deducciones» (REN11).
7. Arrastres entre años (diseño en `docs/conta/renta/diseno_paso7_arrastres.md`; PR A hecho: modalidad por actividad en conjunta, §8.1; **pendiente de confirmar**: deducción del SMI por contribuyente §8.2 y todos los «A CONFIRMAR» del diseño; PR B, los arrastres, **hecho** en `renta/paso7-arrastres-b`: lo decidido; lo que sigue A CONFIRMAR está listado en §9 del diseño) (`conta_renta_arrastre`): pérdidas, bases negativas, deducciones pendientes.
8. Capital mobiliario completo, atribución de rentas, imputaciones (transparencia, derechos de imagen), doble imposición internacional.
9. **Hecho (REN9, 24/12), menos sus deducciones:** escalas y mínimos de 2025 de todas las de régimen común (`motor/autonomicas2025.ts`); la escala da al céntimo (0529) y (0531) en las 44 rentas presentadas de fuera de Madrid. Falta: el tipo autonómico de vivienda habitual de Cataluña (A CONFIRMAR, se usa el 7,5 %).
10. **Hecho en el motor (REN10, 24/12):** módulos (`motor/modulos2026.ts`, las 70 actividades del Anexo II; el cálculo es el del 131) y agrarias (`motor/agrarias.ts`). Solo 2026. **La pre-renta los lee del 131 (REN11):** `estimacion/modulosRenta.ts`, con los datos-base definitivos del año o, si no están, los de enero, y lo dice. **Los quioscos de prensa y el campo (REN12, 25/12)** se apuntan en «Quiosco o campo», en el panel de la renta (`mesa/Campo.tsx`, `prerenta/campo.ts`): con quiosco apuntado, un 659.4 usa su tabla y su índice; el campo no necesita epígrafe ni datos-base. OJO: el modelo 131 de un quiosco o del campo sigue sin calcularse en Sumied (casillas 05 y 06). A CONFIRMAR: el incentivo al empleo por separado en fabricación y resto (pan, 644).
    **Deducciones de Madrid (REN10):** todas las del DLeg 1/2010, en `motor/deduccionesMadrid.ts`; comprueba lo que es de números y lo demás lo da por bueno quien apunta el dato. Se apuntan en «Deducciones», en el panel de la renta (REN11: `mesa/Deducciones.tsx` y `prerenta/apuntado.ts`; se guardan en `conta_renta_persona.datos.renta` del declarante). OJO: «Quitar esta renta» no mira si hay deducciones apuntadas. **Las de las otras catorce comunidades (REN12, 25/12), todas para 2026:** `motor/deduccionesComunidad.ts` y `motor/deduccionesComunidad5.ts` (Aragón, Asturias, Illes Balears, Canarias y La Rioja), con sus campos en `prerenta/camposComunidad.ts`. Lo poco que sigue a mano (9564) está en la cabecera de cada fichero, con su motivo. Las de 2025 de fuera de Madrid no se calculan.
    **REN10, además:** cifras de 2026 (`motor/parametros2026.ts`, `parametrosDe(ejercicio)`): repetir en enero la comparación con el BOE por si una ley de fin de año cambia algo. Ceuta, Melilla y La Palma (art. 68.4; el ejemplo del manual de la AEAT sale al céntimo). Deducciones estatales: alquiler de 2026 (art. 68.6) y autoconsumo (DA 62.ª), que aún no tienen casilla y van con el nombre del artículo; eficiencia, coche y recarga, empresas nuevas. **REN13 (25/12): 237 rentas de 2025 de Bitrix pasadas por el motor, 215 enteras al céntimo**; las otras 22 no caben en la muestra (dos actividades o dos sueldos en el PDF, ventas exentas) o son reparto entre casillas. Corregido con ellas: el capital mobiliario y los alquileres cuentan en las «demás rentas» de los arts. 20 y 32.2 y de la DA 61.ª; la reducción del art. 32.2.3.º suma con la del art. 20 hasta 3.700 € y se reparte en proporción entre directa y módulos; la deducción de sueldos bajos llega hasta la cuota general (0532 + 0533); el reparto del tope de difícil justificación entre actividades, confirmado con un caso. La muestra (solo casillas) no se guarda: se vuelve a sacar de Bitrix.

    **REN13, los ingresos:** `prerenta/ingresos.ts` dice qué se pregunta por apartados (trabajo, bancos, casas, ventas, planes, otros), cómo se lee y cómo pasa al motor; `mesa/Ingresos.tsx` es el cuadro. Se guarda en `conta_renta_persona.datos.ingresos` del declarante y del cónyuge, sin cambio de base. `calcularPrerenta` calcula también a quien no es autónomo, compara conjunta con individual si los dos tienen todo mirado, y da céntimos (`detalle.completa`) si no falta nada. En Ceuta y Melilla no compara, y su sueldo no entra en la deducción de allí.
11. **XML/fichero de presentación** con validación contra el XSD del ejercicio. El diseño de **Renta 2026 de la AEAT aún no está publicado** (ver `docs/` o buscar «formato presentación Renta»: se presenta por fichero; el XSD de cada ejercicio sale hacia primavera). Mira la AEAT antes de decidir.
12. Importación de datos fiscales de la AEAT.
Luego: **pantallas** (embudo de Renta sobre el CRM con etapas por declaración, portal del cliente «Le hemos pedido» con enlace sin contraseña, cobro por la facturación existente), «solo renta» identificado en la ficha (ya existe `conta_crm_cliente_estado.solo_renta`, los clientes «solo renta»), resultado de la renta visible con permiso, y **manual de uso muy profesional** cuando Renta esté terminada (salvo febrero).
Autónomos con libros en Sumied: rendimiento, 130 y retenciones salen de Sumied (zona de la otra cuenta; pídelo por escrito).

## Pre-rentas (REN4, 24/12)
«Preparar pre-rentas» en la mesa (`/conta/renta/declaraciones`): pasa los libros en bloque (`conta_renta_pasar_libros`, con 0599 y 0604), calcula con el motor en el navegador y guarda el resultado aproximado aparte (`conta_renta_prerenta`). Código en `src/modules/conta/renta/prerenta/`; lo que sale de los libros, en `estimacion/librosRenta.ts`.
- Con las cifras de su año (2025 y 2026 cargadas). Sin fecha de nacimiento, como menor de 65; hijos menores de 25, a medias; sin comunidad apuntada, por el domicilio (empresa, ficha de cliente o provincia de ERP10); en Ceuta y Melilla cuenta la actividad como hecha allí, con su deducción; en País Vasco y Navarra no da cifra.
- Medido el 24/12 en el despacho: 154 autónomos activos en directa, 135 de Madrid y con libros de 2026, 18 de fuera. **En módulos, ninguno dado de alta en Sumied, pero en ERP10 hay 88** (65 sin baja, 26 clientes activos): esta campaña, en Renta WEB; el motor, después (propuesto a Julio, sin decidir).
- **Los 130 (REN7):** en Sumied casi no consta ninguno de 2026 y la API de ERP10 no los da. Los trimestres de 1T a 3T ya cerrados y no presentados se calculan con los mismos libros y la calculadora del 130 (`calcularLibrosRenta`). La cifra los descuenta y pide comprobarlos; a la declaración (0604) solo va lo que consta pagado. Con el 70 % o más de los ingresos con retención no se supone ninguno.
- **Casas y alquileres (REN7):** salen de `conta_renta_anterior.datos.casas` (`imputada`, casilla 0089; `neto`, 0154), solo las del titular, y la pre-renta pide confirmar que siguen igual. Comprobado el 24/12 con los PDF: suman lo mismo que 0155 (37 de 37) y 0156 (16 de 16). Una casa sin importe leído se dice y no se cuenta.

## La guía de la campaña (REN6, 24/12)
Se entra por el **inicio** (`/conta/renta`): la cuenta atrás, el plan de la campaña en seis pasos con lo que toca ahora, y las próximas rentas. **Clientes** (`/conta/renta/clientes`): potenciales con su porqué, confirmados y los que no la hacen. La mesa pasa a `/conta/renta/declaraciones`; un enlace viejo con `?ficha=` va solo a ella.
- Todo se decide en `renta/mesa/guia.ts`, sin red. Confirmado = marcado (`conta_renta_confirmada`) o ya pasado del primer paso. Casi seguro = se le facturó una renta este año, está guardada la del año anterior o está marcado para Renta.
- `conta_renta_conocidos` busca «renta» como palabra en las líneas de `conta_cegid_factura`; `conta_renta_sabe` lee la ficha, el CRM y `conta_renta_anterior` (REN5). Lo que sale de una ficha se propone con su origen y una persona lo da por bueno.
- **La AEAT no trae hoy los datos fiscales a Sumied**, y la pantalla lo dice. La AEAT publica documentación para que un programa los descargue; falta leerla y comprobar qué autorización pide.
- Fechas de cada campaña: `FECHAS` en `renta/inicio/modelo.ts`. Las de 2026 están; cada año hay que añadir las suyas.

## El enlace del cliente (REN14, 25/12)
En el panel de cada renta, «Lo que manda el cliente»: se crea un enlace, una persona copia el mensaje y se lo manda (**Sumied no envía nada**). El cliente contesta y sube fotos o PDF en `mi-renta.html#<llave>` (`src/publicas/papeles.ts`), sin cuenta.
- **Quién entra:** la llave y los cuatro últimos caracteres del DNI del declarante, que se miran en cada petición. A los cinco fallos se bloquea; caduca a los 30 días; hacer otro anula el de antes; con la renta cerrada no abre. Sin DNI en la ficha no se puede crear.
- **Dónde va cada cosa:** todo pasa por la función `conta-renta-papeles`. Los ficheros, al almacén privado `conta-renta` (solo lo lee quien lleva Renta); el servidor mira por dentro que sean un PDF o una foto. Lo contestado, a `conta_renta_respuesta`; en la ficha del CRM solo consta que ha contestado y cuántos papeles.
- **Nada entra solo en la renta:** «Revisar y pasar a la renta» enseña qué se apunta (familia, comunidad y apartados que dice no tener) y qué queda a mano. Lo ya apuntado no se pisa (`renta/mesa/papeles.ts`).
- Las preguntas, en `supabase/functions/_shared/renta/papeles.ts`: sus claves son las de `prerenta/ingresos.ts`.
- **Lo siguiente en ese enlace** (Julio, 25/12): ver el resultado y el precio, aprobar y pagar, antes de presentar. Falta también decidir cuánto tiempo se guardan los papeles.

## Las tarifas (REN15, 25/12)
En Renta › Tarifas (`/conta/renta/tarifas`) se cambian los precios con IVA, el último día para reservar, lo que suma la conjunta y el descuento de familia. En el panel de cada renta, «Precio» dice lo que cuesta y deja cambiarlo.
- **El precio lo calcula la base**, en un solo sitio: `conta_renta_precios`. Propone el caso más caro de los que cumple: alquiler o venta en sus ingresos, y autónomo con o sin cuota viva (`conta_linea`, solo se mira). «Trabajador de una empresa cliente» se elige a mano.
- **Reservar** cuenta por el día en que la renta se confirma; sin confirmar, hoy. El descuento de familia va sobre el precio con el suplemento de la conjunta, y se marca a mano.
- **Un precio a mano no se mueve** aunque cambie la tabla. Con algo escrito en «lo que Sumied no calcula» no hay precio hasta que lo pone una persona.
- Cada cambio de la tabla es una fila nueva de `conta_renta_tarifa`: vale la última. Un ejercicio sin tabla hereda la del anterior.

## El visto bueno del cliente y los recordatorios (REN16 y REN17, 25/12)
- **Enseñársela:** en el panel, «Su visto bueno» pone en el enlace del cliente el resultado (se propone el de la pre-renta y lo confirma una persona), el precio y una nota. El mensaje se copia y lo manda una persona.
- **El cliente** la aprueba o escribe una duda. Avisa a quien lleva la renta. En la ficha del CRM no va ninguna cifra.
- **Lo aprobado es lo que veía:** cada vez que se le enseña es una fila de `conta_renta_visto`, y solo vale la última. Al aprobar, el precio queda fijo en `conta_renta_precio`. Si después cambian la modalidad o el precio, el panel lo dice.
- **Falta el pago** en ese mismo enlace, al aprobar (Julio, 25/12). Toca cobros: se habla antes con «Autonomos».
- **Recordatorios** (Renta › Recordatorios): NACEN APAGADOS y solo los enciende un administrador del CRM, que ve antes el correo y a cuántos les tocaría. Van a quien está en «Papeles pedidos» sin contestar o en «Por aprobar el cliente» sin aprobar ni preguntar, con un enlace que vale. Salen por el correo conectado al CRM, en laborables de 10 a 13 (`conta_renta_recordar_pasada`, cron `conta-renta-recordatorios`).

## La guía de uso (REN18, 25/12)
`public/descargas/guia-renta.pdf` (se abre en `https://app.sumied.com/descargas/guia-renta.pdf`, sin contraseña: solo lleva datos inventados). Va en la tarea «Guía de Renta: cómo funciona de punta a punta», igual en Sumied y en Bitrix24. Si cambia una pantalla, se rehace el PDF: su HTML y sus capturas están en `/mnt/project-files/renta-guia/guia/`.

## La renta del año anterior (REN5, 24/12)
«Traer rentas de 2025» en la mesa y en el inicio: se eligen los PDF del modelo 100 presentado (o un fichero de lote con las ya leídas, `TIPO_LOTE` en `anterior/lote.ts`), se ve qué trae cada uno y de quién es, y solo al confirmar se guardan en `conta_renta_anterior` (NIF + ejercicio). El PDF se lee en el navegador. Código en `src/modules/conta/renta/anterior/`.
- Al abrir la renta siguiente, un disparador pone la familia y la comunidad con `datos.origen = 'renta_anterior'`. Nunca pisa lo de una persona: solo rellena si está el declarante solo, sin fecha ni comunidad. Lo guardado a mano lleva `origen = 'persona'`.
- Casas, alquiler, actividad y resultado se guardan, pero **aún no pasan a los datos de la renta nueva** (sí a la pre-renta).
- El lector busca cada dato por casilla **y** rótulo, porque los números se repiten entre apartados. Medido con los 378 PDF de Bitrix: 302 rentas de 2025 y 5 de 2024; 56 sin texto (seguramente escaneados) y 14 que no se reconocen.

## Reglas de cálculo aprendidas (de la muestra)
0197 (RETA a devolver) resta de gastos; el 32.2.3.º no se aplica si hay reducción del art. 20; tipos medios truncados; donativos por mitades redondeando cada mitad; mínimos prorrateados: cada importe se redondea aparte; guardería 1.000 €/año prorrateado por meses; difícil justificación 5 % en simplificada; SMI Ley 5/2025 (340 € hasta 16.576 €, a cero en 18.276 €, otras rentas ≤ 6.500 €); Madrid 2025 mínimos 2.575,85/2.897,83/4.400/4.950 (+3.005,16 el 3.º; ascendientes 1.234,26; +75 años 1.502,58); en conjunta los 2.000 € (art. 19.2.f) y la reducción del art. 20 van UNA vez sobre la suma; pensiones: límite por partícipe. **Datos fiscales siempre con cita** (parámetro por ejercicio y ámbito). Comprueba en la AEAT cualquier cifra antes de usarla.

## Cómo trabajar este módulo
- Diseño en Opus (impuestos = cálculo crítico); construcción en Sonnet. Cada paso: caso inventado + los 50 reales de la muestra siguen cuadrando al céntimo (`tests/conta/renta`). Los casos reales de prueba **solo en producción** y sin datos personales (T11): casillas, nunca nombres/NIF.
- Motor TS puro en `src/modules/conta/renta/motor/` (si hiciera falta en servidor: `supabase/functions/_shared/renta/`).
- PR apilados con squash chocan al traer `main`: merge de main tomando «ours» y comprobar que el diff solo trae lo propio.
- Borrar tablas con FK a `accounts` en una vuelta atrás: antes `lock table accounts, conta_crm_registro in share row exclusive mode`.
- Extraer más muestra de Bitrix (solo lectura): REST `crm.item.list` entityTypeId=1032, año 2025 = `ufCrm19_1716373258=1196`, PDF en `ufCrm15_1777286467411`; `crm.api.item.list` ignora `start`; pdf.js vía `BX.Runtime.loadExtension('ui.pdfjs')`; sacar datos con `get_page_text`. Requiere el Chrome de Julio y su permiso; **Bitrix solo lectura, sin avisos a usuarios**.
- Documentos: diseño del motor https://claude.ai/artifact/QKd2jtU8EapJ7z5DSEvPTW · diseño técnico general https://claude.ai/artifact/Mkehn7odG7zXZDEcrYCGbz · hoja de una página para QBO (privada, sin enviar) https://claude.ai/artifact/T1kRACZRxU1UaL2p9W3V2N.
- La hoja para la gestoría no se envía sin OK de Julio.


> Versión sin datos internos para el repo público: teléfonos, portales y cifras de clientes se pasan por privado.
