# Ficha del cliente v4 · tres direcciones de diseño

Maqueta: `docs/conta/crm/ficha_v4_maqueta.html` (estática, con la piel del CRM y un
selector arriba: dirección A/B/C y claro/oscuro; también `?d=b&tema=oscuro`).
Capturas: rama `capturas/crm/ficha-v4-maqueta`, carpeta `docs/conta/capturas/crm/ficha-v4/`.
Todos los datos son inventados y se ven inventados (T11): «Talleres Ejemplo del Norte»,
NIF B00000000, Villaejemplo, Ana Prueba, Luis Ficticio, Marta Ejemplo, Pablo Inventado.

Solo diseño: no toca base ni código de producto.

## El problema, en una frase

La v3 lo tiene todo pero lo dice todo al mismo volumen: ocho franjas (~600 px) antes de
las pestañas, cajas blancas iguales sin fondo que las separe, el color gastado en todo
(«Activo» en verde encima de un aviso rojo), equipo y servicios repetidos, y ruido
(etiquetas de origen en cada fila, textos de ayuda grises, un resumen en párrafo).

## Lo que comparten las tres direcciones

| Decisión | Por qué |
|---|---|
| **Lienzo gris claro** (`#F3F3F1`) con tarjetas blancas y sombra de 1 px más aro | La separación la hace el fondo, no el borde. Cada sección se ve como un objeto. |
| **Tres tamaños de letra**: 24 (nombre), 15 (títulos de sección y cifras), 13 (todo lo demás) | Jerarquía por tamaño y peso, no por cajas. Títulos en 15/600 en vez de 13 gris. |
| **Un solo estado** que tiene en cuenta lo peor: «● Activo · 1 urgente» | El punto se pone rojo si hay algo urgente; ya no hay un verde que contradiga al rojo de debajo. «Por qué» se abre del propio chip (con «estimado», los tres motivos ✓ y «Corregir»). |
| **Color solo cuando significa algo** | Rojo = urgente, ámbar = revisar, azul = acción o enlace. Las cifras van en tinta; «Debe 0,00 €» no se pinta. El minigráfico, en gris. |
| **Equipo y servicios, una sola vez** | Avatares superpuestos (con «Quién lo lleva» y «Cambiar» al pulsarlos) y «8 servicios» como enlace. En C, el equipo vive en la columna izquierda y no en la cabecera. |
| **Etiqueta de origen al pasar el ratón** | Sumied/Bitrix24/Cegid/GoCardless aparece como una pastilla flotante sobre la fila (captura `…-origen`). Ya no ocupa una columna en cada fila. |
| **Resumen IA en tres puntos**, cada uno con su fuente como pastilla enlazada | Lo que no está en las cifras; nunca las repite. «Rehacer» y «Corregir» se quedan. |
| **Siguiente paso destacado** | Una tarea propuesta con responsable, fecha y «Crear»; las otras sugerencias, en fila con «Crear» al pasar el ratón. |
| **Pestañas fijas**: Ficha, Actividad, Obligaciones, Cobros, Trámites, Documentos y «Más» | Seis más un menú, con contador; ya no hace falta barra horizontal. «Ver como» a la derecha de la barra. Lo que va a «Más»: Contratado (detalle), Notas de cargo, Renta, Certificados y notificaciones, Personas y empresas, Notas. |
| **Iconos de un solo juego** (trazo 1,75, esquinas redondas, 16 px) | Mismo grosor y tamaño en toda la ficha. |
| **Un botón negro por pantalla** | El botón primario (tinta) es solo la acción urgente. «Nuevo» pasa a secundario. El azul queda para «Crear» del siguiente paso. |
| **Personalizar ficha** en el menú «…» | Junto a «Ver como…» y «Corregir el estado». |
| **Modo oscuro** con los tokens oscuros de la piel | Captura de cada dirección en oscuro. |

## Dirección A · Sobria premium (referente: Attio, Linear)

1. Cabecera y cifras en **una sola tarjeta**: dos líneas (nombre + estado + acciones; ficha
   en gris con servicios y equipo) y, separada por una raya, la banda de seis cifras con
   separadores verticales.
2. «Necesita atención (3)» como lista: un punto de color, la frase, la consecuencia y el
   botón; «Ver 3 avisos más, de menos prisa» al pie.
3. Debajo, dos columnas: Datos y Contratado a la izquierda; Siguiente paso (la única
   tarjeta con sombra alta) y Resumen a la derecha.

Protagonista: el aviso urgente, que es lo único con color y con el botón negro.
Antes de las pestañas: **2 bloques, ~560 px con tres avisos** (la v3: 8 franjas).

## Dirección B · Centrada en la acción (referente: Karbon, TaxDome)

1. Cabecera de dos líneas, sin tarjeta, y debajo una **línea de pulso** con las seis
   cifras en texto («185,00 €/mes | Cobro 1 ene | Debe 0,00 € …»).
2. Un único bloque **«Foco»** con sombra alta: a la izquierda, el aviso urgente en grande
   (icono, frase, plazo, «Pedir renovación» y «Ya está renovado») y los demás en fila; a
   la derecha, en un panel gris, Siguiente paso y la lista «Después».
3. La ficha empieza con «Lo que hay que saber» (resumen) y Contratado lado a lado, y
   Datos a lo ancho en tres grupos.

Protagonista: el aviso urgente con su botón. Las cifras pasan a ser contexto, no
tarjetas. Es la más rápida para «abrir, actuar, cerrar»; la más floja si no hay avisos
(entonces el Foco muestra solo el Siguiente paso a lo ancho).

## Dirección C · Tres columnas (referente: HubSpot, Folk)

1. **Izquierda (300 px, fija):** identidad (avatar, nombre, ficha, estado), cuatro
   accesos con nombre (WhatsApp, Correo, Llamar, Nuevo), las seis cifras como lista
   clave–valor, Datos compactos con «Ver los 24 datos», y Quién lo lleva.
2. **Centro:** pestañas fijas, empezando por **Actividad**; «Necesita atención» fijada
   arriba, el compositor (Nota, WhatsApp, Correo, Tarea) y la línea de tiempo por fechas.
3. **Derecha (320 px):** Siguiente paso (la única tarjeta blanca con sombra), Resumen y
   Contratado con «8 servicios» y el grupo.

Protagonista: la conversación con el cliente. No hay nada antes de las pestañas: cero
franjas. Es la mejor para quien trabaja todo el día dentro de la ficha; la que más
cambia la costumbre del equipo.

## Qué cambia frente a la v3

| v3 | A · Sobria | B · Acción | C · Tres columnas |
|---|---|---|---|
| 8 franjas, ~600 px antes de las pestañas | 2 bloques | Cabecera, pulso y Foco | Ninguna: las pestañas arriba del centro |
| Franja de estado verde «Activo» + «Por qué» | Chip «● Activo · 1 urgente» con «Por qué» desplegable | Igual que A | Igual, en la columna izquierda |
| 6 tarjetas de cifras | Banda con separadores dentro de la cabecera | Línea de pulso en texto | Lista clave–valor en la columna izquierda |
| 3 avisos a todo lo ancho, rojo y ámbar de fondo | Tarjeta «Necesita atención» con un punto de color por fila | El urgente en grande; el resto en fila | Fijada arriba de la actividad |
| Chips de servicios y de equipo, y otra vez «Quién lo lleva» | «8 servicios» y avatares, una vez | Igual que A | Equipo solo en la izquierda; servicios en Contratado |
| Botones WhatsApp, Correo, Llamar, «+ Nuevo», «…» | Iconos con nombre al pasar el ratón; «Nuevo» secundario | Igual que A | Cuatro accesos con nombre |
| ~11 pestañas con barra horizontal | 6 + «Más», fijas | 6 + «Más», fijas | 5 + «Más», empezando por Actividad |
| Etiquetas de origen en cada fila | Al pasar el ratón | Al pasar el ratón | Al pasar el ratón |
| Resumen IA en párrafo | 3 puntos con fuente | 3 puntos, «Lo que hay que saber» | 3 puntos cortos |
| Siguiente paso, tarjeta más | Tarjeta con sombra alta y tarea propuesta | Panel del Foco, a la altura del aviso | Primera tarjeta de la derecha |
| Personalizar ficha en la cabecera | En «…» | En «…» | En «…» |
| Cajas blancas iguales sobre blanco | Tarjetas blancas sobre lienzo gris | Igual | Columnas blancas, centro gris |

## Lo que no se pierde

Avisos con su botón · estado con «Por qué», «estimado» y «Corregir» · las seis cifras
(con minigráfico de Debe en A) · Contratado con Cuotas, Trabajos sueltos y Total · el
resumen con sus fuentes, «Rehacer» y «Corregir» · Siguiente paso con «Crear» ·
Quién lo lleva con «Cambiar» · Personalizar ficha · Ver como · modo oscuro · móvil.

## Capturas

En `capturas/crm/ficha-v4-maqueta`, carpeta `docs/conta/capturas/crm/ficha-v4/`:

- `comparar-{a,b,c}-ordenador.png` y `comparar-{a,b,c}-movil.png`: la ficha de hoy (captura
  real: fd17 en ordenador, fd4 en móvil) al lado de la misma vista en v4.
- `v4-{a,b,c}-ordenador-{claro,oscuro}.png` (1440×900), con `-entera` la página completa.
- `v4-{a,b,c}-movil-{claro,oscuro}.png` (iPhone 13).
- `v4-a-ordenador-claro-porque.png` (el «Por qué» abierto) y `v4-a-ordenador-claro-origen.png`
  (la etiqueta de origen al pasar el ratón).

De los referentes (Attio, HubSpot, Karbon…) no se guardan capturas: son productos de
terceros. La comparación lado a lado es con la ficha real de hoy.

## Revisión antes de entregar

Cada captura se pasó por las cinco preguntas: secciones distinguibles de un vistazo, una
sola protagonista, color con significado, sin sobras, detalle cuidado (alineaciones,
espaciado de 4 en 4, un solo juego de iconos, estados al pasar el ratón). Las tres pasan.
Arreglado durante la revisión: avatares que se tapaban, origen que robaba ancho a la
columna, «Ver como» que se salía en C y la cabecera del móvil de A.

---

# C · v4.1 (19/12): la dirección elegida, afinada

Se sigue solo con C. En el selector, «C · v4.1» (`?d=c41`); A, B y C quedan como estaban.
Cambios de Julio, de la revisión de diseño y de quien usa la ficha todo el día.

| # | Pedido | Cómo queda | Por qué así |
|---|---|---|---|
| 1 | Menú lateral replegable | Carril de 56 px solo con iconos. Al pasar el ratón se despliega a 216 px **por encima** del contenido, con sombra, sin empujarlo. Abajo, «Dejar el menú abierto», que se recuerda en el navegador (`crm.menuFijo`) | Los 160 px ganados van a la columna central (de ~600 a ~760 px). |
| 2 | Un solo color de acción principal | El azul de la piel (`#2457F5`), el mismo en claro y en oscuro, para «Pedir renovación», «Guardar» y «Crear tarea». El negro desaparece como color de acción | El azul ya es el del CRM (enlaces, marca). Con letra blanca da 5,6:1 en los dos temas. |
| 3 | La urgente, destacada | Fondo rojo tintado suave y una raya roja de 3 px a la izquierda; el botón principal en azul. Las ámbar, como estaban | Se ve la jerarquía sin repetir el bloque grande de B. |
| 4 | Más peso para el dinero | «Paga al mes» y «Debe» en dos casillas de 15/600 encima de la lista. «Debe» pasa a rojo solo si es mayor que cero (aquí 0,00 €, en tinta) | Es lo primero que se mira al llamar al cliente. |
| 5 | Escribir, plegado | Una línea «Escribe una nota, WhatsApp o correo…» con `N` al lado. Al pulsar (o con N, o T para tarea) se abre el cuadro con Nota, WhatsApp, Correo y Tarea | Ocupa 44 px en vez de 150 px mientras no se usa. |
| 6 | Cabecera mínima al bajar | En ordenador, la columna izquierda es fija: nombre y estado nunca se van, y la barra de herramientas y las pestañas quedan fijas arriba del centro. En móvil, al bajar, aparece una franja con avatar, nombre y «● 1 urgente» encima de las pestañas | En ordenador, repetir el nombre en la cabecera fija sería duplicarlo: ya está a la vista. |
| 7 | Móvil compacto | Avatar de 32 px en línea con el nombre, el estado debajo y los cuatro accesos como fila de iconos. Las cifras bajan detrás de la actividad. La primera pantalla llega a «Necesita atención», con el aviso urgente y su botón | Lo que se hace desde el móvil es actuar, no consultar datos. |
| 8 | Lo que C perdió de la v3 | Barra de herramientas fija sobre las pestañas: «↑ ↓ 12 de 244» (K y J), «Buscar o hacer… Ctrl K», «Ver como: Todo» con texto y «Personalizar». «Personalizar ficha» también en «…» | Todo en una línea de 48 px que no se mueve. |
| 9 | Tareas abiertas | Arriba de la columna derecha, «Tareas abiertas (2)»: casilla para completar, título, avatar, responsable y fecha. «+» con atajo T | Antes de proponer el siguiente paso, se ve lo que ya hay. |
| 10 | Posponer avisos | Cada aviso tiene un reloj, «Posponer este aviso»: 1 día, 7 días, «Hasta una fecha…» | Que lo sabido no moleste cada día. |
| 11 | Copiar datos | Al pasar el ratón por un dato, el icono de copiar a la derecha y su origen junto a la etiqueta («NIF · Sumied»). Al copiar, aviso abajo: «NIF copiado» | Un clic, con confirmación con contenido (regla 8). |
| 12 | Filtro de la actividad | Pastillas Todo, Mensajes, Notas, Tareas, Cobros y Documentos, encima de la línea de tiempo | — |
| 13 | Contratado, abajo y plegable | Último en la derecha, plegado, con el total a la vista (185 €/mes) | Se mira poco; el total basta casi siempre. |
| 14 | Atajos visibles | Tooltips con atajo: «Siguiente · J», «Anterior · K», «Nota N · Tarea T», «Tarea · T»; `Ctrl K` y `N` como teclas dibujadas | — |

**Revisión premium de la v4.1.** Una sola protagonista, la fila urgente: es lo único con
fondo de color, y su botón es el único azul de la columna central. El color siempre
significa algo: rojo urgente, ámbar revisar y azul acción. Arreglado en la revisión: el
carril plegado dejaba asomar el principio de los textos, el reloj de arena de
«Posponer» no se entendía (ahora es un reloj) y el menú de posponer no tenía título.

**Capturas de la v4.1** (en la misma rama de capturas, carpeta `ficha-v4/`):
- `comparar-c41-{ordenador,movil}-{claro,oscuro}.png`: C v4 al lado de C v4.1.
- `v41-c-ordenador-{claro,oscuro}-{plegado,desplegado,fijo}.png`: el menú en sus tres estados.
- `v41-c-movil-{claro,oscuro}.png` y `…-bajado.png`, con la cabecera mínima.
- `v41-c-ordenador-claro-{posponer,escribir,copiar,atajo}.png`: los estados nuevos.

**Ajustes de la revisión de la v4.1 (19/12):**
- Menú plegado: ahora se ve solo el icono «C», centrado; antes se encogía y asomaba «C Cl».
- Menú desplegado por encima: lleva un borde y una sombra hacia la derecha (más honda en oscuro, donde además toma el fondo `--suave`) para no fundirse con la ficha.
- Siguiente paso no repite un aviso: si lo propuesto ya está en «Necesita atención», propone el siguiente distinto («Aclarar la retención con el cliente») y lo explica en una línea. Su «Crear tarea» pasa a secundario: queda un solo botón azul por pantalla.

---

# C · v4.2 (19/12): tras la revisión experta

En el selector, «C · v4.2» (`?d=c42`). Esta versión se pinta desde un cliente de ejemplo,
y los casos difíciles se eligen con `&caso=largo|grupo|fisica|deuda|quince|sinavisos`.

| # | Pedido | Cómo queda |
|---|---|---|
| 1 | Personas de contacto | Bloque fijo bajo la cabecera, en la izquierda: nombre, papel («Administradora · Firma», «Envía facturas»), teléfono, correo y una pastilla verde con el canal preferido junto al dato que toca («prefiere WhatsApp»). Al pasar el ratón: WhatsApp, Correo y Llamar a esa persona. Los accesos de la cabecera preguntan «¿A quién escribes por WhatsApp?», con la preferida marcada. |
| 2 | Quién lo lleva y lo contratado, en la cabecera | Avatares de contable, laboral, fiscal y renta, con «Contable · Luis Ficticio» al pasar el ratón (y al enfocar con el teclado), y «8 servicios» como enlace. Desaparece el bloque «Quién lo lleva» de abajo. |
| 3 | Derecha sin repeticiones | Un solo bloque «Tareas»: primero las abiertas, con casilla, y debajo las «Sugeridas», con «Crear» al pasar el ratón. El Resumen va plegado en una línea («Resumen · quiere revisar el trimestre…»). Contratado se ve desglosado, con «Cambiar lo contratado». |
| 4 | Portátiles | Por debajo de 1440 px, la derecha pasa a un panel lateral que se abre con «Tareas (2)» en la barra y se cierra con Esc. La columna central ocupa el hueco. Los botones de los avisos bajan debajo del texto cuando el centro mide menos de 640 px (con una *container query*, no con el ancho de la ventana). Capturas a 1280, 1366 y 1440. |
| 5 | Posponer | El menú sale por encima de todo: la tarjeta ya no recorta (`overflow` visible) y la columna izquierda deja de tener su propio desplazamiento. El reloj tiene nombre accesible («Posponer el aviso: …») y tooltip «Posponer». |
| 6 | Deuda | Si «Debe» es mayor que cero, la casilla se tiñe de rojo y entra sola en «Necesita atención» como urgente («Debe 370,00 € de dos cuotas devueltas», con «Reclamar»). El estado pasa a «2 urgentes». |
| 7 | Nota interna frente a mensaje al cliente | La nota interna, en ámbar («Nota interna · solo la ve el despacho»), el patrón de las notas internas de Intercom y Front. El mensaje al cliente, en blanco con borde azul y «Para: Carmen Inventada · WhatsApp · 600 000 001 · Cambiar». Al enviar: «¿Enviar a Carmen Inventada? Por WhatsApp al 600 000 001. El cliente lo verá al momento», con «Cancelar» y «Sí, enviar». |
| 8 | Datos difíciles | Captura por caso (ver abajo). |

Además: la cabecera mínima (avatar, nombre y estado, encima de las pestañas) sale ahora
también en ordenador, porque la columna izquierda ya se desplaza con la página.

## Regla de prioridad: «Necesita atención» y «Sugeridas»

**Qué entra en «Necesita atención».** Solo lo que el despacho ha detectado y que impide o
pone en riesgo algo: un bloqueo (certificado caducado, notificación sin abrir), una
discrepancia (datos que no cuadran entre sistemas), una espera vencida (un trámite parado),
o la deuda mayor que cero, que entra sola.

**Orden.**
1. Por gravedad: urgente (rojo), por revisar (ámbar), de aviso (gris).
2. Dentro de cada grupo, por fecha límite, la más cercana primero.
3. Sin fecha, por antigüedad.

Solo el primero, si es urgente, lleva el botón principal y el fondo tintado. Se ven los tres
primeros; el resto se resume en una fila («12 más · 7 por revisar · 5 de aviso · Ver todos»).
Lo pospuesto no se cuenta hasta su fecha.

**Qué entra en «Sugeridas».** Lo que se deduce de la conversación y las notas (un alta
anunciada por WhatsApp, una cita pedida en una nota) y que todavía no es nada:
- **No** se sugiere lo que ya es un aviso: su acción está en el botón del aviso.
- **No** se sugiere lo que ya es una tarea abierta.
- Si un aviso se convierte en tarea, desaparece de «Necesita atención» y aparece en
  «Abiertas». Nunca sale en los dos sitios.

Como mucho, tres sugeridas, cada una con su origen («Lo pidió por WhatsApp · empieza el 8 ene»).

**El color.** Por pantalla hay un solo botón azul: el del primer aviso urgente. Si no hay
aviso urgente, no hay botón azul hasta que se abre el cuadro de escribir, que es donde se
trabaja entonces.

## Datos difíciles (capturas `v42-c-caso-*.png`)

| Caso | Qué se ve |
|---|---|
| `largo` | Razón social de casi 90 caracteres: el nombre ocupa hasta tres líneas con puntos suspensivos y el nombre entero al pasar el ratón. En la cabecera mínima, una línea con puntos suspensivos. |
| `grupo` | Pastilla «Grupo Ejemplo · 3 empresas» bajo la ficha. Al pulsarla, las tres empresas con su estado y «esta ficha» marcada. Contratado añade la consolidación. |
| `fisica` | Persona física de renta: NIF de persona, «Autónoma», dos responsables (fiscal y renta) y una sola persona de contacto, la titular, que prefiere llamada. Las cifras cambian (no hay trabajadores; sí «Renta · Borrador en abril»). |
| `deuda` | «Debe 370,00 €» en rojo; el aviso de deuda el primero, con «Reclamar»; la cuota devuelta en rojo en la actividad. |
| `quince` | Contador 15; se ven los tres primeros por gravedad y debajo «12 más · 7 por revisar · 5 de aviso». |
| `sinavisos` | El bloque desaparece del todo, sin tarjeta vacía. El cuadro de escribir sube al primer puesto y el estado dice «● Activo · al día» con punto verde. |

## Capturas de la v4.2

En `docs/conta/capturas/crm/ficha-v4/` de la rama de capturas:
- `comparar-c42-{1440-claro,1440-oscuro,1366-claro,1280-claro,movil-claro,movil-oscuro}.png`: v4.1 al lado de v4.2, en la misma vista.
- `v42-c-1280-claro-panel.png`: el panel lateral abierto.
- `v42-c-1440-claro-{desplegado,bajado,posponer,a-quien,nota,mensaje-confirma}.png`.
- `v42-c-caso-{largo,grupo,fisica,deuda,quince,sinavisos}.png`.

**Revisión premium.** Repasada cada captura con las cinco preguntas. Arreglado en la
revisión:
- Los accesos perdían su forma al envolverlos en un menú.
- Las personas de contacto ocupaban demasiado con pastillas para cada papel; ahora el papel va en texto.
- El menú «¿A quién…?» heredaba el estilo de los accesos.
- Los menús de la columna izquierda se recortaban.
- La persona física mostraba conversaciones de la empresa.
- El panel lateral repetía el título «Tareas».

## 9 · Cliente suspendido (v4.2, `&caso=suspendido`; listas en `?d=listas`)

**Lo que ya existe, y sobre lo que se diseña** (sin estados nuevos):
- Módulo `src/modules/conta/crm/suspension/` (SUS1–SUS3) y la vista `conta_clientes_suspendidos`.
- Solo hay suspensión **por impago**. La guarda: `desde_at`, `quien` (quién la confirmó), `deuda_cent`, `empresa` y `puedo_levantar`.
- Se levanta sola al pagar todo lo vencido, o a mano con el permiso «Levantar suspensión» y un motivo (`levantarSuspension`).
- La banda roja actual (`BandaSuspendido`) dice: «Suspendido por impago: debe X €. Desde el …, lo confirmó …». Sus botones son «Mandar enlace de pago», «Levantar suspensión» y «Línea de tiempo».
- **Nada se bloquea** (SUS2, decidido por Julio el 14/12). Por empresa, en Ajustes › Pagos y TPV, y **apagado de serie**, se puede pedir motivo al crear una tarea, moverla de etapa o presentar (`conta_cliente_suspension_pedir`, `…_pedir_presentar`).
- Hay otra opción por empresa, «pausar tareas»: las tareas pasan a «En pausa por impago» y vuelven solas al pagar.
- Contestar al cliente no pide motivo nunca.
- Las marcas en listas que ya existen: Clientes («Suspendido · debe X €», `chipSuspendido`), Bandeja (`bdj-marca` «Suspendido») y Ctrl K. **La lista de Tareas no la tiene** (solo el panel de la tarea muestra la pausa).

**En la ficha:**

| Pieza | Diseño |
|---|---|
| Estado | El chip pasa a «⊘ Suspendido», **relleno** en rojo oscuro (`--sus`, #9F1B12; en oscuro #C4291D) con letra blanca. Es distinto de «● Activo · 1 urgente», que es un punto rojo sobre un chip claro. Al pulsarlo: desde cuándo, quién, cuánto debe, cómo se levanta y que responderle no pide motivo. |
| Marca fija | Una banda a todo lo ancho, fija arriba, que no se pospone: «Cliente suspendido desde el 12/11 · Motivo: impago · debe 370,00 € · lo suspendió Ana Prueba», con los tres botones de la banda actual. «Mandar enlace de pago», en blanco, es la acción principal de la pantalla. En móvil la banda no queda fija (ocuparía media pantalla) y solo lleva «Mandar enlace de pago»; al bajar, el chip «Suspendido» sigue en la cabecera mínima. |
| Avisos | Con la banda arriba, ningún aviso lleva el botón principal ni el fondo tintado: la protagonista es la suspensión. La deuda no se repite como aviso (ya está en la banda) y «Debe» va en rojo. |
| Acciones de trabajo | «Pedir renovación», «Revisar», «Ver trámite», «Crear» de las sugeridas y «+ Tarea» abren «Está suspendido. ¿Seguir igualmente?», con el nombre, desde cuándo, la deuda y la caja del motivo («Queda en su línea de tiempo y lo ve el equipo»). Es el mismo texto y el mismo flujo que `DialogoMotivo`. Escribir al cliente y «Ya está renovado» (que corrige un dato) no preguntan. |
| Tareas | La abierta que esté en pausa lleva «⊘ En pausa por impago». |

**En las listas** (`?d=listas`): la misma marca, pequeña y rellena («⊘ Suspendido», y en Clientes «Suspendido · debe 370 €», que es el texto de `chipSuspendido`), en Clientes, Bandeja y **Tareas**. En Tareas, además, «En pausa» si la tarea está pausada. El avatar de la fila lleva un aro del mismo color.

**Para que decida Julio (no lo decido yo):**
1. Hoy el motivo se pide solo si la empresa lo enciende, y viene apagado de serie. La maqueta lo enseña encendido, como pide el encargo. ¿Se queda por empresa o pasa a pedirse siempre?
2. Lo único del código que se acerca a «bloquear» es **pausar las tareas** (`pausar_tareas`). No impide nada, pero las saca de la cola. ¿Debe una ficha suspendida bloquear del todo alguna acción (presentar, mandar un proceso)? Hoy no lo hace ninguna, por la decisión del 14/12.
3. «Lanzar un proceso» no tiene hoy pregunta de motivo: solo la tienen tarea, etapa, presentar y renta. Si se quiere, es un `QuePide` más.

Capturas: `v42-c-caso-suspendido-{claro,oscuro}.png`, `…-movil-{claro,oscuro}.png`, `…-confirmar.png` (ordenador y móvil) y `v42-listas-suspendido-{claro,oscuro,movil}.png`.

---

# Retoques finales de la v4.2 (segunda revisión experta: aprobada para construir)

| # | Retoque | Cómo queda |
|---|---|---|
| 1 | Posponer | El menú se abre en horizontal, hacia la izquierda y encima de su propia fila: «Posponer este aviso · 1 día · 7 días · Hasta una fecha…». Tapa el texto del aviso, nunca sus botones. |
| 2 | Confirmar el envío | Solo la primera vez que se escribe a ese número o correo desde la ficha, o al cambiar de destinatario. La confirmación lo dice: «Es la primera vez que le escribes aquí…». Después se envía directamente, con aviso de lo enviado. |
| 3 | Suspendido | El motivo se pide una vez por cliente y día; lo que se haga después ese día no pregunta («El motivo de hoy ya está en su línea de tiempo»). En rojo solo van la banda y la insignia. La deuda, los puntos de los avisos, el resumen de «más avisos», «En pausa» y los datos caducados pasan a neutro. |
| 4 | Las cifras cuadran | La insignia cuenta los **urgentes** («Activo · 1 urgente»). El bloque, **todos** los avisos, y repite el urgente: «Necesita atención 6 · 1 urgente». |
| 5 | Avatares del equipo | Área y nombre en el tooltip y al enfocar con el teclado («Contable · Luis Ficticio»). En el caso de grupo, la pastilla del grupo va encima, en su propia línea, y no los empuja. |
| 6 | En pausa por impago | Las dos tareas abiertas salen en pausa: es la regla del código (abajo, «Tareas»). |
| 7 | Columna izquierda | Cada contacto en dos líneas: nombre y papel; debajo, el dato del canal que prefiere y su icono en verde. El correo, al pasar el ratón (y en el tooltip del botón de correo). Las cuatro cifras (Al mes, Debe, Plazo, Contacto) en una línea dentro de la cabecera, con el detalle en el tooltip (próximo cobro, modelo del plazo). El NIF con su botón de copiar, debajo del nombre. «Datos» asoma en 1440×900 sin bajar. |

## Regla (a): qué entra en «Necesita atención» y en qué orden

**Entra** lo que el despacho ha detectado y que impide o pone en riesgo algo. Hay cinco tipos:
0. **Plazo legal vencido o en riesgo** (añadido el 19/12): una obligación de la AEAT fuera de plazo y sin presentar, o que vence en 3 días o menos y no está presentada. **Siempre urgente y siempre la primera**, por delante de cualquier otro aviso. Ejemplos de la maqueta: «El 111 del 3T está fuera de plazo desde hace 60 días» y «El 202 vence mañana y no está presentado». Su botón lleva a Obligaciones.
1. **Bloqueo:** algo sin lo que no se puede trabajar o presentar (certificado caducado, notificación de la AEAT sin abrir, poder sin firmar).
2. **Deuda:** «Debe» mayor que cero entra sola. Si el cliente está **suspendido**, la deuda no entra como aviso: ya está en la banda.
3. **Discrepancia:** dos fuentes que no cuadran (retención distinta en Cegid, IBAN distinto en GoCardless).
4. **Espera vencida:** un trámite o una firma parados más de lo previsto.

**No entra:** lo que es una tarea (va a «Tareas»), una sugerencia (va a «Sugeridas»), ni lo que solo informa sin pedir nada (va a la actividad).

**Gravedad:**
- **Urgente (rojo):** bloquea un plazo legal en los próximos 30 días, o una deuda con más de 30 días.
- **Por revisar (ámbar):** cualquier discrepancia o espera vencida.
- **De aviso (gris):** lo demás.

**Orden:**
0. Primero los plazos legales vencidos, del más antiguo al más reciente; después los que están en riesgo, del más cercano al más lejano.
1. Por gravedad.
2. Dentro de cada gravedad, por fecha límite, la más cercana primero.
3. Sin fecha, el más antiguo primero.

Se ven los tres primeros; el resto, en una fila con su recuento por gravedad. Solo el primero, si es urgente y el cliente no está suspendido, lleva el fondo tintado y el botón principal. Lo pospuesto sale de la cuenta hasta su fecha; lo urgente se puede posponer como mucho 7 días. La insignia de la cabecera cuenta solo los urgentes; el bloque, todos.

**Sugeridas:** lo que se deduce de mensajes y notas y que todavía no es ni aviso ni tarea. Nunca repiten un aviso ni una tarea abierta. Un aviso que se convierte en tarea sale de «Necesita atención». Como mucho, tres.

## Regla (b): qué hace la suspensión con cada cosa

Base: SUS1–SUS3 (`src/modules/conta/crm/suspension/`, migración `20261214T2141_sus2_pedir_motivo.sql`). **Decidido por Julio el 19/12:**
1. El motivo se pide **siempre**, una vez por cliente y día.
2. **Nada se bloquea.**
3. **También se pide al lanzar un proceso.**
4. **Las tareas ligadas a un plazo legal no se pausan.**

Hoy el motivo depende de un ajuste de empresa, apagado de serie. Con lo decidido, ese ajuste desaparece.

| Cosa | Qué hace hoy el código | Decidido (19/12) |
|---|---|---|
| **Tareas abiertas** | Si la empresa tiene «pausar tareas» encendido, **todas** las abiertas del cliente (sin hacer y sin archivar) pasan a «Esperando · En pausa por impago». Vuelven solas, como estaban, al pagar o al levantar la suspensión (`_conta_cliente_tareas_pausar` y su reanudar). | Se pausan las abiertas, **salvo las ligadas a un plazo legal** (una obligación de la AEAT), que siguen como estaban: el plazo de Hacienda no se para por el impago. |
| **Crear una tarea o moverla de etapa** | Pide motivo si la empresa lo enciende. | Pide motivo siempre, una vez por cliente y día. |
| **Obligaciones con plazo legal (presentar impuestos, Renta)** | Nunca se bloquean. Piden motivo si la empresa lo enciende (`…_pedir_presentar`). | Nunca se bloquean. Piden motivo siempre (una vez al día). El aviso de plazo sigue saliendo. |
| **Mensajes al cliente** (WhatsApp, correo, llamada) | Nunca preguntan. | Igual. Es la vía para que pague, y «Mandar enlace de pago» es la acción principal de la banda. |
| **Procesos** (lanzar un proceso o una plantilla de tareas) | No preguntan: no está entre los casos que piden motivo (tarea, etapa, presentar, renta). | Piden motivo, una vez al día, como un caso más. |
| **Notas internas, corregir datos, «Ya está renovado»** | No preguntan. | Igual: no es trabajar para el cliente. |
| **Levantar la suspensión** | Solo con el permiso y con motivo; se levanta sola al pagar todo lo vencido. | Igual. |

Nada de esta tabla bloquea.

### Aviso al cliente suspendido antes de un plazo: se envía solo (decidido por Julio el 19/12)

Sustituye a «Nada sale solo» de la propuesta anterior (más abajo, en «Aviso al cliente suspendido antes de un plazo»). Lo demás de aquella propuesta sigue en pie: el disparo a N días, el destinatario, la plantilla, que no se repite para el mismo plazo y que va en «Necesita atención».

1. **Se prepara y se programa.** A N días del plazo (7 de serie) se prepara el mensaje con la plantilla R1 y queda **programado** para N−2 días antes del plazo, a las 9:00. El día y la hora se configuran. Si cae en sábado, domingo o festivo, sale el día hábil anterior a las 9:00.
2. **Se avisa, de forma visible**, a una sola persona: el gestor del cliente; si no tiene, su responsable; si no hay ninguno, la cola de la Bandeja. Lo ve así:
   - en «Necesita atención», como aviso urgente: «Se enviará solo el lunes a las 9:00 a Carmen Inventada · WhatsApp», con tres botones:
     - «Ver y editar» abre el cuadro de escribir con el texto, y lo editado es lo que sale;
     - «Enviar ya» manda el mensaje con la confirmación de siempre;
     - «No enviar» pide un motivo, de 3 a 500 letras;
   - una notificación al responsable (campana o push), **una sola vez**.
3. **Si nadie hace nada**, se envía solo a la hora programada, por el canal preferido de la persona que firma. Si ese canal no está disponible (por ejemplo, el WhatsApp aún espera la aprobación de Meta), va por correo. Si no hay ningún canal, no se envía, y el aviso pasa a «No se ha podido enviar · falta un canal», siempre urgente.
4. **Línea de tiempo:** «Aviso de suspensión enviado automáticamente · 202 (3.er pago) · por WhatsApp a Carmen Inventada». Si se canceló: «No enviado · {motivo} · {quién}». En los dos casos, no vuelve a salir para ese plazo.
5. **Ajuste por empresa**, en Ajustes › Pagos y TPV, junto al resto de la suspensión:
   - «Enviar solo» (de serie, por decisión de Julio);
   - «Revisar siempre antes de enviar»: se queda preparado y no sale sin un clic, como en la propuesta anterior.

   El mismo ajuste guarda N, el día de envío (N−2) y la hora (9:00). Lo cambian solo los administradores (`puedo_cambiar`).
6. **Nunca sale si ya no toca.** Si el cliente paga antes de la hora y se levanta la suspensión, el aviso programado se anula solo, y la línea de tiempo dice «Aviso anulado: el cliente pagó». Tampoco sale si el modelo ya está presentado, ni si la suspensión se ha levantado a mano. Esto se comprueba **en el momento del envío**, no al programarlo.

Es el único mensaje a clientes que sale sin un clic. Es una excepción a «nada sale a clientes sin el OK», autorizada por Julio solo para este aviso y desactivable por empresa.

---

# Pestañas Obligaciones, Cobros y Trámites (v4.2, `&pest=obligaciones|cobros|tramites`)

Parten de lo que ya hay en la ficha: `secciones/SeccionObligaciones.tsx` (FD12b),
`secciones/SeccionCobros.tsx` con `LoQuePaga.tsx`, y `secciones/SeccionTramites.tsx` (FD11).
Se cambia la piel; las piezas y los textos son los de hoy. «Necesita atención» vive en
Actividad; en estas pestañas manda su propio contenido.

**Obligaciones** (calendario fiscal; hoy también es una rejilla modelo × periodo):
- Arriba, ejercicio 2025 · 2026 · 2027, el resumen en pastillas («1 fuera de plazo · 3 en curso · 6 pendientes · 15 presentadas») y el bloque «Fuera de plazo».
- La rejilla tiene una fila por modelo, con su periodicidad, y columnas 1T–4T y Anual. Cada celda lleva estado y fecha. Los estados son los de hoy: Presentada, En curso, Pendiente, Fuera de plazo y No aplica (raya).
- **Suspensión.** Cada obligación dice si sigue corriendo aunque el cliente esté suspendido. Las de la AEAT llevan un reloj, con el tooltip «Plazo legal de la AEAT: sigue corriendo aunque el cliente esté suspendido», y la leyenda lo explica. Con el cliente suspendido:
  - el reloj pasa a texto, «No se para»;
  - arriba, en neutro: «Los plazos de la AEAT siguen corriendo aunque el cliente esté suspendido…»;
  - la obligación interna («Conciliación bancaria», **ejemplo propuesto**, hoy no existe ese tipo) queda «En pausa por impago» y atenuada.
- Al pulsar una celda se abre su panel, con lo de hoy: plazo (también el de domiciliación), de dónde sale, periodicidad, último cambio y quién lo hizo, y nota. Los botones son los de hoy: «Apuntar como presentada», «Volver a pendiente» y «Marcar «no procede»». Con el cliente suspendido, «Apuntar como presentada» pide el motivo del día (regla (b)).

**Cobros** (hoy, de solo lectura):
- Arriba, la frase de hoy: «… se hace desde Cobros». Los botones **solo llevan a la pantalla de Cobros**: «Reclamar en Cobros ↗» y «Enlace de pago en Cobros ↗» si hay deuda; si no, «Abrir en Cobros ↗». La pantalla de Cobros es de la cuenta A y no se toca.
- Debajo, los mismos bloques de hoy:
  - «Cómo paga»: forma, quién lo emite, día de cargo, banco con el IBAN tapado, impagados y mandato, con la pastilla «Al día» o «Debe 370,00 €».
  - «Próximos cargos», con su total.
  - «Cobrado por mes»: 12 barras con la leyenda de hoy (cobrado, devuelto o reclamado, sin datos) y el detalle en el tooltip.
  - «Recibos» de 12 meses, con estado, y «Facturas» de Cegid y Sumied, con la pastilla de origen.
- Con el cliente suspendido, lo devuelto va en neutro: el rojo es solo de la banda.

**Trámites** (copia de Bitrix24, de solo lectura):
- Pastilla «Bitrix24 · solo lectura» y la segmentación de hoy: Abiertos, Hechos y Todos.
- Cada trámite lleva su embudo, «Paso 5 de 6 · Esperando firma», la barra de avance, «En este paso desde…» y, si pasa del límite, «Parado: 9 días en este paso (límite 5)» en ámbar.
- Única acción, «Abrir en Bitrix24 ↗». Pie: «1 parado por encima del límite…» y «Para moverlo de paso, hazlo allí».

Capturas: `v42-pest-{obligaciones,cobros,tramites}-1440-claro.png`, `v42-pest-obligaciones-suspendido-1440-claro.png` y `v42-pest-cobros-suspendido-1440-claro.png`.

# Permisos

**Suspender y levantar** (SUS1, migración `20261214T1912_sus1_cliente_suspendido.sql`):

| Acción | Quién | Dónde está |
|---|---|---|
| Suspender | Nadie lo hace a mano desde la ficha. El cliente queda suspendido cuando una persona **envía** la suspensión del servicio en cobranza (`conta_recobro_suspension` pasa a «enviado»); el disparador guarda quién la envió, y ese es el «lo suspendió» de la banda. | Cobranza (cuenta A) |
| Levantar sola | Sumied, al leer que se ha pagado todo lo vencido. | Automático |
| Levantar a mano | Quien tenga `puedo_levantar`: los **administradores de la cuenta** y las personas de la lista `levantan` del ajuste de la empresa (Ajustes › Pagos y TPV). Pide un motivo de 3 a 500 letras. **No es una clave de permisos**: es la función `_conta_cliente_puedo_levantar(company)`. Si alguien no lo tiene: «No tienes el permiso «Levantar suspensión»: lo tienen los administradores y quien diga Ajustes › Pagos y TPV.» | Banda de la ficha |
| Cambiar los ajustes (a quién se avisa, quién levanta, qué pide motivo, pausar tareas) | Solo administradores (`puedo_cambiar`). | Ajustes › Pagos y TPV |

En la ficha, «Levantar suspensión» solo sale a quien puede levantarla. Los demás ven la banda con «Línea de tiempo» y «Mandar enlace de pago».

**«Ver como»** (`indice/modeloIndice.ts`). Las áreas son Todo, Fiscal y contable, Laboral, Cobros y Renta. Al arrancar se usa, por orden, la elección de la persona, la guardada y la deducida de su departamento; si no hay ninguna, Todo. Lo que no es del área **se atenúa, no se oculta** (regla 7), y al pulsarlo se ve.

| Sección | Todo | Fiscal y contable | Laboral | Cobros | Renta |
|---|---|---|---|---|---|
| Datos, Personas de contacto, Actividad | ✓ | ✓ | ✓ | ✓ | ✓ |
| Contratado | ✓ | atenuado | atenuado | ✓ | atenuado |
| Cobros y facturas, Notas de cargo | ✓ | atenuado | atenuado | ✓ | atenuado |
| Obligaciones | ✓ | ✓ | atenuado | atenuado | ✓ |
| Trámites, Documentos | ✓ | ✓ | ✓ | atenuado | ✓ |

En la v4, las pestañas fuera del área van en gris, con su contador. «Necesita atención» y Tareas muestran primero lo del área y después el resto.

**Para decidir:** las secciones tienen también los papeles «despacho» y «comercial», que no son áreas del selector y solo se ven con «Todo». Laboral no tiene sección propia, solo Trámites y Documentos. Un comentario de `SeccionObligaciones.tsx` aún habla de «Ver como Despacho», que no existe.

# Requisitos de la obra

Son condiciones para dar la ficha por construida, no deseos:

1. **La ficha abre en menos de 300 ms**, medido desde el clic en la lista hasta la cabecera, «Necesita atención» y la primera pantalla de Actividad pintadas, en un portátil normal con la base de producción. Las pestañas, el resumen IA y Contratado pueden llegar después, con su esqueleto, sin mover lo ya pintado.
2. **J y K al instante**: el cliente siguiente o el anterior se pinta en menos de 100 ms. Para eso, los dos vecinos de la lista se precargan mientras se mira el actual, y la URL cambia sin recargar.
3. **Todos los atajos funcionan** y salen en los tooltips:
   - `N` nota, `T` tarea, `J`/`K` cliente siguiente o anterior, `Ctrl K` buscar, `Esc` cerrar panel o menú.
   - Ninguno salta si se está escribiendo en un campo.
   - Una prueba e2e los recorre todos.
4. Lo de siempre: modo oscuro, móvil, «Ver como», «Personalizar ficha» y la prueba de navegabilidad (regla 50).


## Aviso al cliente suspendido antes de un plazo (propuesta de Julio, 19/12)

**Regla:**
- **Cuándo sale.** El cliente está suspendido y tiene una obligación con plazo legal (AEAT) sin presentar, a N días o menos de su plazo. N vale 7 de serie y se cambia por empresa, en Ajustes › Pagos y TPV, junto al resto de la suspensión.
- **Dónde sale.** Como aviso **urgente** en «Necesita atención»: «El 303 y el 111 vencen el 20/01 y el cliente está suspendido · avisarle». Debajo, cuántos días faltan y si ya se le avisó. Si vencen varios modelos el mismo día, salen en un solo aviso.
- **El botón.** «Preparar aviso» abre el cuadro de escribir como **mensaje al cliente**:
  - Destinatario: la persona de contacto que **firma**, por su **canal preferido**. Si no hay nadie con ese papel, la primera persona de contacto, y se puede cambiar con «Cambiar».
  - Texto: la plantilla ya rellena.
- ~~**Nada sale solo.**~~ **Cambiado el 19/12:** se envía solo, programado. Ver «Aviso al cliente suspendido antes de un plazo: se envía solo» en la regla (b). Con el ajuste «Revisar siempre antes de enviar», sigue valiendo lo de aquí: el gestor lo revisa y lo envía con la confirmación de siempre. Es un mensaje al cliente: no pide el motivo de la suspensión.
- **Después.** Queda en la línea de tiempo: «Aviso de suspensión enviado · 303 y 111 del 4T», a quién y por qué canal. El aviso desaparece y **no vuelve a salir para ese plazo**; sí saldrá para el siguiente. Si se paga y se levanta la suspensión, desaparece solo.
- **Posponer.** Se puede, como cualquier aviso, pero nunca más allá del día anterior al plazo.

**Sobre «también como tarea sugerida».** Choca con la regla (a): una sugerida no repite un aviso, y esa repetición fue lo que más criticó la primera revisión. Propuesta: sale como sugerida («Avisar del 303 y 111 del 20/01») **solo si el aviso se pospone**, para que no se pierda de vista. En la maqueta, por eso, no sale en las sugeridas. **Para que lo confirme Julio.**

**Plantilla** (variables entre llaves; los datos de ejemplo de la maqueta son inventados):

> Hola, {nombre}:
>
> Te escribimos desde el despacho porque se acercan {n_plazos} plazos de Hacienda:
> · Modelo {modelo} ({nombre_modelo}) del {periodo}: vence el {fecha}.
> *(una línea por modelo)*
>
> Tu cuenta con nosotros está suspendida por impago ({deuda} pendientes). Te lo recordamos para que estos plazos no te cuesten dinero: si un modelo se presenta tarde, la AEAT cobra recargos de entre el 1 % y el 15 %, más intereses, y si es ella quien lo reclama, puede poner sanciones desde el 50 % de lo que haya que ingresar.
>
> Puedes regularizar aquí: {enlace_pago}
>
> En cuanto esté al día, seguimos con todo como siempre. Si tienes cualquier duda, contesta a este mensaje.

Las cifras de recargos y sanciones son las generales de la Ley General Tributaria (recargo por presentación tardía sin requerimiento: 1 % más 1 % por mes durante el primer año, y 15 % más intereses después; sanción por infracción con requerimiento: desde el 50 %). **El despacho debe validar la redacción** antes de usarla. El enlace es el mismo de «Mandar enlace de pago» (`pagar.html?t=…`).

**Al construirlo**, este aviso será una **plantilla de respuesta del plan de plantillas (R1)**, que el despacho puede editar, con las variables de arriba. «Editar la plantilla», en el cuadro, lleva a esa plantilla.

Capturas: `v42-c-caso-suspendido-claro.png` (el aviso en «Necesita atención»), `v42-aviso-plazo-escribir-1440-claro.png`, `v42-aviso-plazo-atencion-movil.png` y `v42-aviso-plazo-escribir-movil.png`.


---

# Tercera revisión (19/12): fechas y plazos vencidos

**1 · Fechas de plazo corregidas.** El 303 del 4T vence el **30/01**; el 20/01 es el del 111 (y el del 115). Corregido en todos los sitios:
- el aviso del certificado: «Bloquea el 303 del 30/01»;
- la cifra «Plazo» de la cabecera, que ahora es el próximo plazo real: el 202 del 20/12, mañana en la fecha de la maqueta (19/12);
- la plantilla al cliente;
- los textos de las direcciones A, B, C y v4.1.

En la v4.2, todas las fechas salen de un solo objeto, `PLAZOS`, el que pinta el calendario de Obligaciones. El aviso al suspendido agrupa por fecha real:
- en «Necesita atención», el que vence dentro de los N días: «El 202 vence mañana y el cliente está suspendido · avisarle», con los de enero en la línea de debajo (111 el 20/01, 303 el 30/01);
- en la plantilla, una línea por modelo con su fecha: lo vencido, lo de mañana y, aparte, «Y en enero: …».

Un solo aviso, con las fechas separadas, es más claro que dos avisos que piden lo mismo al mismo cliente.

**Regla: ninguna fecha de plazo se escribe a mano**, ni en la pantalla ni en las plantillas. Toda fecha de un modelo sale del calendario de Obligaciones (`conta_crm_obligacion` y su cálculo de plazos), y las plantillas la reciben como variable (`{fecha}`). En la obra hay una prueba unitaria por modelo y periodo, contra la fecha legal:

| Modelo | Periodo | Plazo |
|---|---|---|
| 303 | 4T | 30/01 |
| 111 | 4T | 20/01 |
| 115 | 4T | 20/01 |
| 390 | anual | 30/01 |
| 202 | 3.er pago | 20/12 |
| 200 | anual | 25/07 |
| 130 | 4T | 30/01 |

Con la corrección a día hábil de siempre (sábado, domingo o festivo: el siguiente hábil) y su prueba.

**2 · «Plazo legal vencido o en riesgo»**, tipo nuevo en la regla (a): siempre urgente y el primero. En la maqueta, el 111 del 3T (60 días fuera de plazo) encabeza «Necesita atención», con «Abrir el 111» como único botón principal, y debajo «El 202 vence mañana». La cuenta pasa a «Necesita atención 7 · 3 urgentes».

**3 · Cobros:** quitado «Total 370 €» de «Próximos cargos», porque se confundía con la deuda.

También he renombrado un trámite: «Firma del 111 del 4T» pasa a «Firma del 036 de modificación». En diciembre no se firma un 111 del 4T, y chocaba con el 111 del 3T fuera de plazo.


**Nota de fechas (comprobada al cerrar, 19/12).** Con la corrección a día hábil, dos plazos de la maqueta se mueven:
- el 202 del 20/12/2026 cae en **domingo**, así que el plazo real es el lunes **21/12/2026**;
- el 303 del 30/01/2027 cae en **sábado**, así que el plazo real es el lunes **01/02/2027**.

La maqueta enseña la fecha sin corregir. En la obra, la fecha mostrada es siempre la ya corregida, y las unitarias de la tabla comprueban las dos cosas: la fecha legal y su corrección en estos dos años.
