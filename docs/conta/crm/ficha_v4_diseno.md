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
