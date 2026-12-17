# Renta · Repaso premium del diseño (lista, ficha, comparativa)

Diseño de Opus del 16/12/2026, pedido por Julio al ver las capturas de la P1 (PR #1234): «extremadamente simples; además
de útil y cómodo, ha de ser una imagen muy comercial y vendible; es obligatorio ser premium en diseño». **Solo
diseño:** no toca el motor, ni migraciones, ni código de pantallas. Lo construyen PR pequeños después (§8).

**Dirección elegida por Julio (añadido de la coordinadora, 16/12):** el lenguaje de **v0 / shadcn/ui / panel de
Vercel**, con Linear como segundo referente. La maqueta y este documento ya van en esa dirección (§1.3, §3).

- **Maqueta navegable:** `docs/conta/renta/maqueta/index.html` (un solo fichero, sin red, letra incrustada, datos
  inventados). Rutas `#/lista`, `#/ficha/ana`, `#/ficha/carla-dani`, `#/comparativa/carla-dani`, `#/vacio`; forma con
  `?tema=oscuro` y `?densidad=compacto`, o con los botones de arriba.
- **Capturas:** rama `capturas/renta/diseno-premium`, carpeta `docs/conta/capturas/renta/diseno-premium/` (§7).
- **Datos:** todos inventados (T11). Nombres con apellido «Prueba», «Ejemplo», «Ficticia» o «Inventado»; las cuentas
  cuadran al céntimo para que la maqueta se pueda leer como una declaración, pero ninguna es de nadie.

> **A COMPROBAR** = lo que esta sesión no ha podido ver ni verificar. Sale marcado donde toca y resumido en §9.

---

## 0. Las decisiones, arriba

1. **La causa de la letra serif de las capturas es un fallo, no una elección** *(corregido el 16/12, medido en el
   navegador al construir R1)*: `.crm-piel` pide `font-family: var(--s-letra)`, pero `--s-letra` solo existe dentro
   de `.cx` (`conta/diseno/tokens.css`), y `MarcoRenta` no envolvía su piel en `.cx` como hace el CRM
   (`crm/piel/Piel.tsx:97`). La variable salía vacía, no se cargaba ninguna fuente web y la letra caía a la del
   sistema, que en el contenedor de las e2e es serif. *(La primera versión de este documento decía que faltaba el
   `font-family` en `.renta-marco`: era incompleto.)* Es el PR R1 (§8).
2. **Lenguaje v0/shadcn construido a mano, sin dependencias nuevas:** neutros zinc sin tinte, bordes de 1 px,
   sombra mínima (`0 1px 2px rgba(0,0,0,.05)`), radios coherentes (12 / 8 / 6 px), **panel encajado** (el contenido
   en una tarjeta blanca sobre un marco zinc-50, como el *sidebar inset* de shadcn), lateral con selector de despacho
   arriba y persona abajo, tarjetas de cifra con insignia, gráfico de área con degradado, pestañas con contador. El
   repo **no** tiene Radix ni shadcn: cada pieza se hace con la piel del CRM/Renta. Gráficos con `recharts` (ya está)
   o SVG propio; iconos con `lucide-react` (ya está).
3. **Letra: Geist, la que ya carga Sumied** (`conta/estilo/index.ts:12-13`, `@fontsource-variable/geist` y
   `geist-mono`). No se añade ninguna fuente nueva. Cifras en Geist con `tabular-nums`, no en mono; el mono queda
   solo para los números de casilla (`0435`).
4. **El dinero tiene su gramática:** cifra grande con los céntimos a la mitad de tamaño y en tinta secundaria;
   «a devolver» en verde profundo, «a ingresar» en ámbar tostado (**pagar no es un error: nunca rojo**).
5. **Cada resultado se explica en la misma pantalla:** «Cómo se llega» en tres pasos (de los ingresos a la base, de
   la base a la cuota, de la cuota al resultado). El último es una **balanza** (lo que toca pagar frente a lo ya
   pagado) donde la diferencia rayada **es** lo que se devuelve o se ingresa.
6. **La ficha no abre con 60 filas:** abre con el resultado, la explicación y seis cifras; las casillas van **por
   bloques del modelo 100, plegadas**, cada bloque con su casilla clave a la vista. La tabla entera, detrás de «Ver
   las 56 casillas en una tabla». Ninguna se esconde (regla 7): plegar no es ocultar, el número del bloque lo dice.
7. **La comparativa conjunta/individual es una decisión, no una tabla:** frase con la cifra («En conjunta, Hacienda
   les devuelve 1.351,62 €»), el ahorro aparte («+412,30 € más que por separado»), un gráfico divergente
   (devolver a la derecha, ingresar a la izquierda) y **tres razones con su casilla**. La tabla completa, después.
8. **La lista es la mesa de la campaña:** cuatro tarjetas de cifra (a devolver, a ingresar, por revisar,
   presentadas), el gráfico «Ritmo de la campaña» (calculadas y presentadas, acumulado por día) y la tabla con
   pestañas por estado con su número (filtran); filas con avatar, estado en insignia, datos con barra de
   «fiscales», último cálculo y resultado.
9. **Móvil de verdad, no encogido:** filas-tarjeta, la explicación apila etiqueta y barra, y en la ficha una **barra
   fija abajo con el resultado** que acompaña al hacer scroll.

---

## 1. Investigación de competencia y referentes

### 1.1 Lo que se pudo y lo que no se pudo ver (léase primero)

**Visto el 16/12/2026** con Playwright (1440 × 900), cuando Julio autorizó abrir la red. Las capturas son **solo
para uso interno** (scratchpad de la sesión): ni al repositorio ni a ninguna rama. Aquí van descripciones propias y
enlaces.

| Web | Resultado | Qué se ve |
|---|---|---|
| [ui.shadcn.com/examples/dashboard](https://ui.shadcn.com/examples/dashboard) | **Visto** | El panel de referencia de shadcn (§1.3) |
| [vercel.com/templates/…/next-js-and-shadcn-ui-admin-dashboard](https://vercel.com/templates/next.js/next-js-and-shadcn-ui-admin-dashboard) | **Visto** | Plantilla de panel de Vercel: mismo lenguaje |
| [v0.app](https://v0.app/) | **Visto** | Portada de v0 (campo de petición y plantillas); no un panel |
| [holded.com/es](https://www.holded.com/es) | **Visto** (con aviso de cookies encima arriba) | Maquetas de producto en la página (§1.2) |
| [taxfix.com/es-es](https://taxfix.com/es-es/) | **Visto** | Página comercial; ninguna pantalla de resultado |
| [qonto.com/es](https://qonto.com/es) | **Visto** | Página comercial oscura; tarjetas de producto pequeñas |
| [mercury.com](https://mercury.com/) | Solo la portada | Titular enorme sobre fondo oscuro con halo violeta; el resto se carga al hacer scroll y no llegó a pintarse |
| [stripe.com/es](https://stripe.com/es), [linear.app](https://linear.app/) | **Sin estilos** | Sus hojas de estilo salen de otros hosts que siguen vetados: se ven como texto plano. **No visto** |
| [a3asesor \| ren](https://www.wolterskluwer.com/es-es/solutions/a3asesor-ren), [Sage](https://www.sage.com/es-es/software-asesorias-y-despachos/), [Revolut](https://www.revolut.com/es-ES/) | **403 del sitio** | Bloqueo propio a bots (verificación de Cloudflare). **No visto**; no se insistió |
| TaxDown, Declarando, Xolo, Pennylane | **No conecta** | Error de túnel desde este entorno: el nombre autorizado no coincide con el que sirve la web (por ejemplo, `www.` o una redirección). **No visto**; no se probaron variantes |

Ninguna de las webs de renta enseña en público su pantalla de resultado, desglose o comparativa conjunta/individual.
Para eso hacen falta **capturas de las aplicaciones por dentro** (Julio, o una cuenta de prueba): sigue en §9.

### 1.2 Software de renta (consumo y despacho)

| Producto | Lo que dice la fuente | Qué nos enseña | Fuente |
|---|---|---|---|
| **TaxDown** (consumo, ES) | El resultado se presenta como «A pagar 412 € / Con TaxDown / A devolver +634 €», con el número de «Deducciones aplicadas» y quién lo revisó; «Justificante de la AEAT disponible». | Resultado arriba, con signo y verbo; un **antes/después** como argumento de venta; la persona que revisa da confianza. | [taxdown.es](https://taxdown.es/), [ficha en App Store](https://apps.apple.com/es/app/taxdown/id1503998673) |
| **Taxfix** (consumo, DE/ES) | Visto el 16/12: la portada es comercial (bloque de color, móvil con «Laura es tu asesora», packs con precio, garantías). No enseña la pantalla del resultado. Según su ayuda: unas 70 preguntas y, al acabar, «immediately receive a free calculation of your estimated refund»; los formularios se generan por detrás y se revisa todo antes de enviar. | La cifra estimada es el premio del recorrido; el formulario oficial queda **detrás**, no delante. | [support.taxfix.de](https://support.taxfix.de/hc/en-us/articles/28595920662301-How-does-the-app-work), [taxfix.com/es-es/declaracion-conjunta](https://taxfix.com/es-es/declaracion-conjunta/) |
| **Declarando** (autónomos, ES) | Una reseña destaca la «interfaz sencilla»; analiza los datos fiscales y busca deducciones según la situación y la comunidad. | No hay descripción de pantallas. **No visto** (no conecta, §1.1). | [dineo.es](https://www.dineo.es/blog/mejores-apps-de-ayuda-declaracion-de-la-renta), [declarando.es](https://declarando.es/declaracion-renta-autonomos) |
| **Xolo** (autónomos, ES) | «Your dashboard shows in real time what you'll owe on your next tax return». | El número que importa, **vivo** y en el panel; para Sumied, el neto de la campaña en la lista. | [xolo.io/es-en/tax-forecast](https://www.xolo.io/es-en/tax-forecast) |
| **a3asesor \| ren** (despacho, Wolters Kluwer) | «Calcula simultáneamente la liquidación conjunta e individual, e informa sobre la más favorable», también con datos incoherentes; tiene un simulador con informes detallados del cálculo. | La comparativa automática es **lo mínimo** en despacho; lo que diferencia es cómo se cuenta. | [ficha de producto](https://assets.contenthub.wolterskluwer.com/api/public/content/2411621-ficha-producto-a3asesor-ren-d74afcf279), [simulador](https://www.wolterskluwer.com/es-es/solutions/a3asesor-ren/simulador-de-renta) |
| **Renta WEB** (AEAT, contraste) | «Resumen de declaraciones: en esta ventana se muestra la comparativa de los cálculos resultantes en función de la opción de tributación… En la cabecera aparece el resultado de la declaración para cada tipo de tributación.» | Es el **suelo**: el gestor ya tiene la comparativa gratis. Sumied tiene que explicar el **porqué**, que Renta WEB no da. | [Manual técnico Renta WEB 2024 (PDF)](https://www3.agenciatributaria.gob.es/static_files/Sede/Biblioteca/Manual/Tecnicos/Renta/2024/RentaWEB2024.pdf) |
| **Sage Despachos Connected** | Incluye «renta 100» entre sus módulos; en su foro hay quejas de «incidencias graves… especialmente en el módulo de renta» en plena campaña. | La fiabilidad en campaña también es diseño: nada que salte, estados de carga con hueco. | [sage.com](https://www.sage.com/es-es/software-asesorias-y-despachos/), [foro de Sage](https://communityhub.sage.com/es/sage-despachos-connected/f/discusion-general/269464/incidencia-continuada-del-modulo-renta) |
| **Cegid (Diez / Despachos)** | Portal del Asesor incluido; el resto es marketing de modelos. | **No visto.** | [cegid.com](https://www.cegid.com/ib/es/productos/software-programa-erp-asesorias-gestorias/conexion-clientes/) |
| **Holded** | Visto el 16/12: maquetas de producto en la portada. Tarjetas tintadas en pastel; **insignias de evento flotantes** con punto de color («● Factura emitida · importe»); cifra grande con su referencia en pequeño al lado («05:30:00 de 08:30 h»); teselas de cifra tintadas («Margen +38 %» en verde); filas de inventario con la cantidad en insignia y en rojo la baja. Sin pantalla de renta. | Referencia en pequeño junto a la cifra (ya en «3 de 12»); **tesela tintada para la cifra con intención** (aplicado a «Cambio +18,18 €»). | [holded.com/es/despachos](https://www.holded.com/es/despachos) |

### 1.3 Referentes de producto premium (v0 y shadcn primero, por elección de Julio)

| Referente | Lo que dice la fuente | Principio que se toma | Fuente |
|---|---|---|---|
| **v0 (Vercel)** | Guías de terceros: los proyectos de v0 usan Geist como sans y Geist Mono como mono, primitivas de shadcn/ui y tokens zinc/neutral; recomiendan evitar «generic card grids». Vercel tiene una plantilla oficial de panel con Next.js y shadcn/ui. | Es la suma de shadcn + Geist + neutros: **la maqueta reproduce ese lenguaje a mano** (lateral encajado, tarjetas de cifra, gráfico de área, tabla con pestañas). | [skills.sh (v0-dev)](https://skills.sh/vercel-labs/vercel-plugin/v0-dev), [plantilla de Vercel](https://vercel.com/templates/next.js/next-js-and-shadcn-ui-admin-dashboard), [saasui.design](https://www.saasui.design/pattern/dashboard/v0) |
| **shadcn/ui** | **Visto el 16/12** ([panel de ejemplo](https://ui.shadcn.com/examples/dashboard)): lateral con el nombre de la empresa arriba y la persona abajo; botón primario negro en la cabecera del panel; cuatro tarjetas de cifra (descripción, cifra grande sin céntimos pequeños, **insignia con flecha y tendencia** «+12,5 %», pie en negrita con icono y una línea apagada debajo); gráfico de área **monocromo** (dos grises con degradado, **punto al final de cada línea**, globo con cuadraditos de color); conmutador de periodo («Last 3 months · 30 days · 7 days»); **pestañas fuera de la tabla** con contador y acciones a la derecha; tabla con filas bajas, insignias de estado con icono (círculo verde con ✓ para «Done») y **paginación al pie** («Rows per page · Page 1 of 7»). Temas por variables CSS; los modernos en OKLCH; colores base Neutral, Stone, Zinc, Mauve, Olive, Mist y Taupe; zinc descrito como el preset de referencia por terceros (no confirmado: los documentos dicen «neutral» en su ejemplo). Radio como token (ejemplo 0,5 rem). | Pocas variables semánticas (fondo, tarjeta, borde, apagado, primario) y un radio que deriva los demás. | [ui.shadcn.com/docs/theming](https://ui.shadcn.com/docs/theming), [v3.shadcn.com/docs/theming](https://v3.shadcn.com/docs/theming) |
| **Vercel / Geist** | Página oficial: «Geist Sans is designed for interfaces and body copy… Geist Mono prioritizes readability in code and tabular content», nueve pesos, licencia OFL. La escala de grises exacta solo aparece en copias de terceros. | Geist para todo; Geist Mono solo para códigos de casilla y fórmulas. | [vercel.com/geist](https://vercel.com/geist), [vercel.com/font](https://vercel.com/font/geist) |
| **Linear** | Reconstruyó su generador de temas en **LCH** «perceptually uniform»: tres entradas (base, acento, contraste) en vez de 98 variables por tema; **Inter Display** para títulos y la Inter normal para el resto; menos azul en los cálculos de color «for a more neutral look». | Temas derivados de pocos tokens; títulos con más carácter que el texto; grises neutros, no azulados. | [How we redesigned the Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui), [changelog 20/03/2024](https://linear.app/changelog/2024-03-20-new-linear-ui) |
| **Stripe** | Fuentes de terceros (no oficiales) atribuyen a Stripe la Söhne y cifras tabulares (`tnum`) en datos financieros; se contradicen sobre qué usa el panel. | Cifras tabulares en todo importe. Lo demás, **no verificado**. | [fontalternatives.com](https://fontalternatives.com/inspiration/stripe-sohne/), [design.hagicode.com (no oficial)](https://design.hagicode.com/designs/stripe/DESIGN.md) |
| **Mercury** | Visto el 16/12 solo la portada: titular enorme en letra propia sobre fondo casi negro con un halo violeta y botones en píldora. Varias fuentes secundarias le atribuyen una familia propia (Arcadia) con titulares de peso 480 y una paleta oscura como señal premium; otra lo contradice. | Peso intermedio en titulares grandes; el oscuro cuidado como **primera clase**, no como inversión de colores. | [blakecrosley.com (secundaria)](https://blakecrosley.com/es/guides/design/mercury), [adminlte.io](https://adminlte.io/blog/fintech-dashboard-design-examples/) |
| **Qonto / Pennylane** | Prensa sobre el rediseño de Qonto: deja la redondez juguetona por «tonos más serios», más cercano a un banco tradicional. | En un producto de dinero, **serio gana a simpático**. | [presse-citron.net](https://www.presse-citron.net/la-neobanque-francaise-qonto-fait-peau-neuve-place-a-la-maturite/) |
| **Wealthfront / Revolut** | Solo un caso de estudio personal («my eye is always on the total dollar number, dark and large») y quejas en el foro de Revolut sobre un gráfico que tapa el saldo. | La cifra total, grande y oscura; un gráfico que estorba al número es peor que no tenerlo. | [medium.com](https://medium.com/@Soengle/redesigning-wealthfront-46788da03265), [community.revolut.com](https://community.revolut.com/t/pointless-graph/44165) |

### 1.3 bis Qué cambió en la maqueta tras verlo (16/12)

| Visto en | Cambio | Por qué es mejor |
|---|---|---|
| shadcn | Insignia de tendencia en las tarjetas de cifra («↗ +2 esta semana») y pie con icono y negrita | La cifra deja de estar sola: dice hacia dónde va |
| shadcn | Punto al final de cada serie del gráfico | Marca el valor de hoy sin etiqueta |
| shadcn | Pestañas por estado fuera de la tabla, búsqueda y orden a su derecha; paginación al pie | La tabla queda limpia y el filtro se lee como navegación |
| shadcn | Estado final (Revisada, Presentada) con círculo y ✓; los demás, punto | Se distingue lo acabado de lo pendiente sin leer |
| Holded | Tesela de cifra tintada para la que tiene intención («Cambio +18,18 €» en verde suave) | El color solo aparece donde significa algo |

Lo que **no** se tomó: el pastel y los degradados de Holded (restan seriedad a un producto de impuestos), la letra
propia y el halo de Mercury (marca ajena) y el titular-espectáculo de las portadas (esto es una herramienta, no una
página comercial).

### 1.4 Conclusión: diez principios para Renta en Sumied

1. **La cifra manda.** Una por pantalla domina (el resultado, el neto de campaña, el ahorro de la conjunta); el resto
   se ordena por debajo. *(Wealthfront, TaxDown.)*
2. **Los céntimos, a media voz.** Entero grande, céntimos al 50 % y en tinta secundaria, euro al 42 %. Se lee el
   orden de magnitud de un vistazo y el céntimo sigue ahí.
3. **Cifras tabulares siempre**, alineadas a la derecha, con el signo menos tipográfico (−) y separador de miles
   también en cifras de cuatro dígitos (`5.671,53`; `Intl` en `es-ES` no lo pone por defecto). *(Stripe.)*
4. **El color del dinero es semántico y sobrio:** verde profundo = a devolver, ámbar tostado = a ingresar, gris =
   sin calcular o cero. Rojo solo para errores del sistema. *(Qonto: tonos serios.)*
5. **Todo resultado trae su porqué** en la misma pantalla, en lenguaje de cliente («Ya pagado durante el año», «Lo
   que le toca pagar») y con la casilla al lado para el gestor. Es lo que Renta WEB no da.
6. **Primero el resumen, el detalle a un clic.** Bloques plegados con su total; la tabla de casillas, detrás de un
   botón. *(Taxfix: el formulario por detrás.)*
7. **Un sistema de pocos tokens** y dos temas de primera clase; grises zinc (D1: neutros, apenas fríos), sin el tinte
   azul de las plantillas genéricas ni el cálido del papel. *(Linear, shadcn.)*
8. **Profundidad por borde, no por sombra** (v0): panel encajado sobre zinc-50, tarjetas blancas con borde de
   1 px y sombra de un píxel; nada de marcos grises gruesos ni sombras difusas.
9. **El movimiento informa y nunca cambia un dato:** las barras crecen desde su origen al entrar (0,8 s), las cifras
   grandes suben 6 px y aparecen (0,45 s) **con su valor final en el DOM desde el primer pintado** (lector de
   pantalla, e2e y capturas leen siempre el valor verdadero; nada cuenta desde cero), los bloques se despliegan con su
   altura real; con `prefers-reduced-motion`, nada se mueve.
10. **Lo que falta se dice con elegancia y con su motivo:** «Texto oficial pendiente · por qué», «Sin calcular»,
    «Sin declarante» en ámbar suave. Ni se inventa ni grita.

---

## 2. Diagnóstico de la P1 (capturas de `capturas/renta/pantalla-1-ejemplos`)

| Lo que se ve | Por qué pasa | Cómo queda |
|---|---|---|
| Letra con serifa (Times) | El marco de Renta no va dentro de `.cx`: `--s-letra` sale vacía (§0.1) | Geist en todo el marco |
| Cuatro tarjetas de cifras iguales, con icono de color | Pieza genérica `Total` | Tarjetas de cifra con insignia y pie, gráfico de ritmo y pestañas por estado (§5.1) |
| Resultado en verde/ámbar de 19 px, sin jerarquía | Una sola talla para todo | Gramática del dinero (§3.3) |
| Ficha con 60 filas de casillas seguidas | Tabla sin agrupar | Bloques plegados + «Ver todas» (§5.3) |
| Comparativa en dos cajas de texto | Sin pieza propia | Decisión + divergente + razones (§5.4) |
| «Sin descripción» en ámbar fuerte | Aviso en vez de estado | «Texto oficial pendiente · por qué» (§5.5) |

---

## 3. Dirección de arte

### 3.1 Tipografía

| Uso | Familia | Talla / alto | Peso | Tracking | Notas |
|---|---|---|---|---|---|
| Cifra héroe (resultado) | Geist | 60 px / 0,95 (compacto 48, móvil 52) | 600 | −0,045 em | céntimos 50 %, € 42 % |
| Cifra de tarjeta (neto, comparativa) | Geist | 34 px / 1,1 (móvil 26) | 600 | −0,035 em | céntimos 55 % |
| Título de página | Geist | 30 px / 1,1 (compacto y móvil 26) | 600 | −0,03 em | |
| Título de sección | Geist | 20 px | 600 | −0,02 em | |
| Título de tarjeta | Geist | 17 px | 600 | −0,015 em | |
| Cuerpo | Geist | 14 px / 1,5 | 400 | 0 | `cv11` activado |
| Secundario | Geist | 13 px | 400 | 0 | |
| Etiqueta / pie | Geist | 12 px | 400–500 | 0 | |
| Sobretítulo | Geist | 12 px mayúsculas | 500 | +0,07 em | «RENTA · CAMPAÑA DE 2026» |
| Número de casilla | Geist Mono | 12 px | 400 | 0 | tinta terciaria |
| Fórmula de la traza | Geist Mono | 11,5 px | 400 | 0 | «0012 − 0013 = …» |

Toda cifra: `font-variant-numeric: tabular-nums` y `white-space: nowrap`. La letra ya está en el proyecto
(`@fontsource-variable/geist`, `geist-mono`); la maqueta la lleva incrustada solo para abrirse sin red.

### 3.2 Tokens de color (claro / oscuro), con contraste medido

Se proponen como variables `--r-*` dentro de `.renta-marco`, **derivadas de las de la piel del CRM** donde existen
(acción, bien, aviso), para no abrir una segunda paleta en Sumied.

| Token | Claro | Oscuro | Uso | Contraste (medido) |
|---|---|---|---|---|
| `--r-marco` | `#FAFAFA` (zinc-50) | `#0F0F11` | lateral y alrededor del panel | — |
| `--r-fondo` / `--r-capa` | `#FFFFFF` | `#09090B` (zinc-950) | panel y tarjetas (los separa el borde) | — |
| `--r-capa-2` | `#FAFAFA` | `#111113` | cabeceras de tabla, píldoras | — |
| `--r-capa-hover` | `#F4F4F5` (zinc-100) | `#18181B` | fila al pasar, fondo de pestañas | — |
| `--r-linea` / `--r-linea-2` | `#E4E4E7` / `#D4D4D8` | `#27272A` / `#3F3F46` | bordes 1 px | — |
| `--r-tinta` | `#09090B` | `#FAFAFA` | texto principal, botón primario | — |
| `--r-tinta-2` | `#3F3F46` (zinc-700) | `#D4D4D8` | secundario | 10,44 / 13,46 |
| `--r-tinta-3` | `#71717A` (zinc-500) | `#A1A1AA` | terciario, ceros, etiquetas | 4,83 sobre capa, 4,63 sobre marco / 7,76 |
| `--r-tinta-pest` | `#52525B` (zinc-600) | `#A1A1AA` | pestaña inactiva sobre zinc-100 | 7,03 / 6,91 |
| `--r-barra-neutra` | `#D4D4D8` | `#3F3F46` | barras sin intención (lo ya pagado) | — |
| `--r-accion` | `#2457F5` | `#7393FF` | foco, enlaces, el último cálculo | 5,00 / 6,43 |
| `--r-devolver` | `#057A55` | `#4ADE9B` | cifra «a devolver» | 5,36 / 11,57 |
| `--r-devolver-barra` | `#10A36E` | `#34C784` | barras (no texto) | — |
| `--r-ingresar` | `#A44A06` | `#F7B267` | cifra «a ingresar» | 5,90 / 10,91 |
| `--r-ingresar-barra` | `#E07B1F` | `#E8913A` | barras (no texto) | — |
| `--r-aviso` / `-tinta` | `#FFF8EB` / `#8A4B00` | `#251B0B` / `#F5C46B` | insignias «Desfasado», «Sin datos» | 6,44 / 10,47 |
| Estados (punto) | ámbar `#D97706` · cielo `#0EA5E9` · violeta `#7C3AED` · azul `#2457F5` · verde `#059669` · gris `#8A8A93` | iguales | solo en el punto; el texto de la insignia va en tinta | — |

Se midió con la fórmula WCAG 2.1 (luminancia relativa). Dos tropiezos corregidos: un primer gris para los 0,00
(`#9A9AA2`, 2,79:1) **no pasaba AA** y se quitó (el cero se distingue por el peso, 400 frente a 500); y el gris
apagado de shadcn (zinc-500) sobre el fondo de las pestañas (zinc-100) da **4,40:1**, así que la pestaña inactiva
usa zinc-600.

Sombras: `0 1px 2px rgba(0,0,0,.05)` (claro) y `0 1px 2px rgba(0,0,0,.4)` (oscuro); la alta, solo para globos.
Radios: 14 px panel, 12 px tarjeta, 8 px control, 6 px insignia.

### 3.3 Gramática del dinero

- **Resultado (D2):** verbo arriba con icono («A devolver ↓») y **cifra héroe en color**: verde `--r-devolver` si
  se devuelve, ámbar `--r-ingresar` si se ingresa, también los céntimos; el «€», en tinta terciaria. **Es lo único que
  destaca en la ficha:** la cuenta de debajo («Ya pagado durante el año − Lo que le toca pagar = Hacienda le
  devuelve»), el «Resultado» del resumen, la tesela «Cambio» y el total de «Cómo se llega» van en tinta; el color de
  la explicación queda solo en la diferencia rayada de la balanza. Contraste medido (WCAG 2.1), cifra sobre blanco y
  sobre el tinte suave de la tarjeta: devolver 5,36 / 4,85 (claro) y 11,57 / 8,91 (oscuro); ingresar 5,90 / 5,30
  (claro) y 10,91 / 8,80 (oscuro). Todo AA, incluso a tamaño de texto normal. En una fila de lista: la cifra en
  verde/ámbar y debajo «A DEVOLVER» en 11 px. En la comparativa: en color solo la cifra de la tarjeta favorable.
- **Signo:** en la ficha se dice con palabras, sin signo. En casillas y tablas técnicas se usa el signo de la
  casilla (0670 negativa = a devolver), con «−» tipográfico.
- **Sin calcular** no es una cifra: texto de 13 px en tinta terciaria, sin peso.
- **Contexto en píldoras:** tipo efectivo, ingresos del año y diferencia con el cálculo anterior.

---

## 4. Piezas (nombres propuestos para `src/modules/conta/renta/pantalla/piezas/`)

| Pieza | Qué es | Dónde |
|---|---|---|
| `Importe` | cifra con céntimos pequeños, color por signo, `tabular-nums`; tallas `fila`, `tarjeta`, `heroe`; al montar sube y aparece, con el valor final ya escrito (§6) | todas |
| `ChipEstado` | punto de color + texto en tinta | lista, ficha |
| `Avatar` / `AvatarPar` | iniciales sobre tinte derivado del nombre; la pareja, solapada; sin declarante, «?» en ámbar discontinuo | lista, ficha |
| `MarcoEncajado` | panel con borde de 1 px sobre fondo zinc-50, barra con la miga y los controles de tema y densidad, y la alerta de «inventados» dentro; en móvil, panel a pantalla completa. **Sin lateral propio** (corregido al construir R1b, 16/12): Renta va dentro del marco de Sumied (`MarcoSegun` → `Marco` o `MarcoNucleo`), que ya trae el menú; un segundo lateral duplicaría la navegación. El lateral de la maqueta es solo el de Sumied dibujado para dar contexto | todas (solo dentro de Renta: el marco de Sumied no se toca en este encargo) |
| `TarjetaCifra` | descripción, insignia, cifra de 30 px, pie con la «mayor» o la «más parada»; degradado del 3 % hacia abajo | lista |
| `GraficoRitmo` | área acumulada (calculadas en tinta, presentadas en verde), rejilla discontinua, cruz y globo al pasar; con `recharts` | lista |
| `PestanasEstado` | pestañas con contador que filtran (`?estado=`) | lista |
| `TarjetaResultado` | verbo + héroe + cuenta + píldoras + «Para revisar» | ficha |
| `ComoSeLlega` | tres pasos: cascada (ingresos → gastos → bases), cuota y deducciones, balanza (cuota frente a pagado con la diferencia rayada). **Una escala por paso, escrita en el propio paso** («Escala: de 0 a 32.712 €», «Misma escala que el paso 1», «Escala ampliada: de 0 a 5.831 €»): la misma cifra no se pinta con dos largos sin decirlo. Barras en neutro (zinc-400 los importes, zinc-200 lo pagado; en oscuro `#71717A` y `#3F3F46`), la tinta para las cifras y el verde solo en la diferencia: nada pesa más que la cifra héroe (D2) | ficha |
| `ResumenCifras` | seis cifras con su casilla, en rejilla de 1 px | ficha |
| `BloqueCasillas` | cabecera plegable (icono, nombre, subtítulo, n.º de casillas y cuántas sin texto, casilla clave con su importe) y filas con casilla, texto, fórmula e importe | ficha |
| `DecisionModalidad` | frase con cifra, ahorro, divergente, tres razones | ficha conjunta, comparativa |
| `Divergente` | barras desde un eje central: devolver a la derecha, ingresar a la izquierda | comparativa |
| `BarraResultadoMovil` | barra fija abajo con el resultado (solo < 900 px) | ficha |

---

## 5. Pantallas

### 5.1 Lista (`#/lista`)

- Banda «Datos inventados» (solo en ejemplos y en la maqueta).
- Cabecera: sobretítulo «Renta · campaña de 2026», título «Declaraciones del ejercicio 2025», selector de ejercicio
  como control segmentado («2025 · 2024 (3)»).
- **Cuatro `TarjetaCifra`:** A devolver 7.811,53 € (5 declaraciones; la mayor), A ingresar 2.926,33 € (3; la
  mayor), Por revisar 3 (insignia «1 desfasada»; la más parada), Presentadas 3 de 12 con barra de avance.
- **`GraficoRitmo`:** «Ritmo de la campaña», acumulado diario de calculadas y presentadas, con «Campaña · 30 días ·
  7 días».
- Tabla: `PestanasEstado` (Todas 12 · Faltan datos 3 · Por calcular 1 · Por revisar 3 · Revisada 2 · Presentadas
  3), búsqueda y orden. «Declaraciones · Ejemplos inventados» pasa a control segmentado junto al ejercicio. Columnas: Quién
  (avatar, nombre, subtítulo con modalidad y una seña) · Estado (+ «Desfasado») · Datos («14 datos · 9 de datos
  fiscales» con barra) · Último cálculo · Resultado. La flecha de la fila aparece al pasar.
- Pie: cuántas, cómo van ordenadas y los atajos (`/`, `↑↓`, `Intro`).

**Estados: de la base a la pantalla** (`conta_renta_declaracion.estado`, `check` de
`supabase/migrations/20261210T2150_r02_renta_tablas.sql`; la etiqueta es la de la P1, `diseno_primera_pantalla.md`
§2.3):

| `estado` | Etiqueta | Punto | Insignia |
|---|---|---|---|
| `borrador` | Faltan datos | ámbar | punto |
| `datos_completos` | Por calcular | cielo | punto |
| `calculada` | Por revisar | violeta | punto |
| `revisada` | Revisada | azul | círculo con ✓ |
| `presentada` | Presentada | verde | círculo con ✓ |
| `rectificada` | Rectificada | gris | punto |

**«Desfasado» es derivado, no un estado:** no se guarda. Sale cuando, para una declaración,
`max(conta_renta_dato.cambiado_at)` es posterior a `max(conta_renta_calculo.calculado_at)` (algún dato cambió después
del último cálculo), o cuando la `huella_parametros` del último cálculo no es la de los parámetros vigentes del
ejercicio. Las dos columnas de fecha y la huella están en la migración del repo; **A COMPROBAR** contra
`information_schema` de producción antes de construirlo, y **A COMPROBAR** también de dónde sale la «huella
vigente» (`conta_renta_parametro` no guarda huella: se calcula; ver cómo la calcula el motor).

**Modo «Ejemplos inventados»:** no hay fechas reales. En el producto, en esa pestaña, **no se pintan** el gráfico
«Ritmo de la campaña», las insignias de tendencia («+2 esta semana») ni la columna «Último cálculo» con fechas
inventadas: se ocultan o dicen «Ejemplo: se calcula al abrir». La maqueta los enseña para ver el diseño. En
«Declaraciones», el gráfico sale de `conta_renta_calculo.calculado_at` (calculadas) y
`conta_renta_declaracion.presentada_at` (presentadas), y la tendencia, de las mismas fechas.

### 5.2 Ficha individual (`#/ficha/ana`)

- Volver, banda, cabecera con avatar grande, nombre, chips y la línea del cálculo (fecha, motor, parámetros);
  «Abrir cliente».
- **Héroe en dos columnas:** `TarjetaResultado` (400 px) y `ComoSeLlega`. «Para revisar» lista lo que el gestor debe
  mirar (casillas sin texto, datos puestos a mano, cambio frente al cálculo anterior) y salta a su sección.
- Subnavegación fija: Resumen · Casillas 56 · Personas · Datos de partida 14 · Cálculos anteriores 2.
- `ResumenCifras` (seis), `BloqueCasillas` (nueve bloques; el primero abierto), Personas, Cálculos anteriores
  (línea de tiempo; el último con punto de acción).

### 5.2 bis «Cómo se llega»: el mapeo casilla → paso (R4, validado contra el motor, 17/12)

Lo escribe `src/modules/conta/renta/pantalla/camino.ts`; solo agrupa casillas que ya calculó el motor (ninguna cuenta
fiscal nueva). Lo que no tiene casilla propia (gastos, deducciones) sale **por resta**, para que cada paso cuadre con el
siguiente. Dos individuales elegidas («por separado») se **suman** paso a paso.

| Paso | Línea | De dónde sale |
|---|---|---|
| 1 | Ingresos íntegros | Trabajo (0003 + 0007 + 0008 + 0024 + 0009 + 0010, antes de la reducción 0011) · actividades (0180 de cada actividad) · alquileres (los ingresos de cada inmueble alquilado: el motor no los deja en casilla, salen de los datos) · capital mobiliario (0036, sin negativos) · ganancias patrimoniales (0422 + 0420 positiva) · rentas atribuidas (1605) |
| 1 | + Rentas imputadas | 0155 (inmuebles a disposición): entra en la base sin ser un cobro, por eso va en su línea |
| 1 | − Gastos y reducciones | Íntegros + imputadas − bases. La nota lo reparte: lo íntegro de cada fuente menos su neto (0025, 0235, 0156, 0041; pérdidas 0422 − 0424) y el resto, reducciones y compensaciones de la base (0461, 0492, 0501…) |
| 1 | = Bases liquidables | 0505 (general tras compensar negativas anteriores; si es negativa, 0) + 0510 (ahorro) |
| 2 | Cuota íntegra | 0545 + 0546 (la nota cita el mínimo personal y familiar estatal, 0519) |
| 2 | − Deducciones | Cuota íntegra − 0595. La nota las nombra: vivienda (0547 + 0548), donativos (0552 + 0553), autonómicas (0564), SMI (0414), otras (0588–0591) |
| 2 | = Cuota resultante | 0595 |
| 3 | Lo que le toca pagar | 0595 + 0612 (abonos anticipados cobrados) + 0661 |
| 3 | Ya pagado y a su favor | 0609 + 0611 (maternidad) + 0613 (guardería) + 0660 |
| 3 | Diferencia rayada | Pagar − a favor = **0670** (al céntimo, por construcción del motor: 0670 = 0595 − 0609 − 0611 + 0612 − 0613 − 0660 + 0661) |

**La hipótesis de §9.3 no cuadraba** («cuota = 0587, pagado = 0609»). Misma vara antes y después (regla 31), resultado
0670 frente a la cuenta de cada mapeo, en céntimos:

| Ejemplo | 0670 | Hipótesis (0587 − 0609) | Mapeo (camino.ts) |
|---|---|---|---|
| E1 | −41.628 | −41.628 | −41.628 |
| E2 | 222.272 | 222.272 | 222.272 |
| E3 (conjunta) | −135.162 | −135.162 | −135.162 |
| E4 | 58.316 | 58.316 | 58.316 |
| E5 | −601 | **4.919** (¡a ingresar!) | −601 |
| E6 | −389.762 | **−186.429** | −389.762 |

E5 falla por la deducción del SMI (0414), que el motor resta después de 0587; E6, por maternidad y guardería (0611,
0613), que se restan después de la cuota diferencial (0610). Por eso la cuota de la balanza es **0595** y la maternidad
va **al lado de lo pagado** («Ya pagado y a su favor»), no restando cuota: así la cuota nunca sale negativa.

Validado en `tests/unit/modules/conta/renta/camino.test.ts`: los seis ejemplos; en E3, cada individual, las dos sumadas
y la conjunta; y quince casos inventados que pasan por cada camino del motor (capital mobiliario, vivienda, donativos,
previsión social, maternidad mayor que la cuota, abono anticipado 0612, 0660/0661, base general negativa, dos
actividades, SMI, pérdidas que compensan ganancias, alquiler con pérdidas e imputación, mayor de 75 con ascendiente,
sin rentas, comunidad sin parámetros autonómicos). Si `RENTA_MUESTRA` apunta a la muestra real (fuera del repositorio,
T11), la misma prueba la recorre; en esta sesión no estaba a mano: **A COMPROBAR** con ella.

**Casos raros encontrados**

- **Una deducción que no cabe en su tramo.** Si la deducción autonómica supera la cuota autonómica, 0571 se queda en 0
  aunque la estatal siga positiva: la suma de las deducciones con nombre es mayor que la línea «Deducciones». La nota
  lo dice («caben X: la cuota de un tramo no baja de cero»). Visto con «mayor de 75 con ascendiente».
- **Base general negativa.** 0505 negativa cuenta 0 en «Bases» (lo negativo pasa a 1391 para años siguientes): todo lo
  perdido cae en «Gastos y reducciones».
- **Sin ingresos** (Dani en E3, individual): las escalas dicen «Sin ingresos en el año» y las barras no se pintan.
- **0660 y 0661** entran al motor como dato y no tienen texto que citar: se nombran por su número.
- **Tipo efectivo** = 0595 ÷ ingresos íntegros (sin las imputadas, que no son cobro). Cierra la propuesta de §9.5 con la
  cuota que se pinta en la balanza.
- **«Para revisar»** dice hoy solo lo que el motor sabe: casillas calculadas sin texto citable (`casillas.ts`), datos
  de entrada (casillas sin traza: en los ejemplos, puestos a mano) y avisos del motor (traza sin casilla). El «cambio
  frente al cálculo anterior» y la píldora «Cambio» **no se pintan**: no hay cálculos guardados (§5.1).

### 5.3 Casillas: bloques y «Ver todas»

Bloques y su casilla clave: Trabajo (0025) · Capital mobiliario (0031) · Capital inmobiliario (0156) · Actividades
(0231) · Ganancias y pérdidas (0424) · Bases (0500) · Mínimo personal y familiar (0519) · Cuotas (0587) ·
Resultado (0670). **Rangos y casillas clave: A COMPROBAR** contra el diccionario 2025 (§9). La fila clave va
resaltada en el tono de acción. Los ceros, en tinta terciaria y peso 400, **se enseñan** (regla 7). La fórmula de la
traza va a la derecha en mono («0018 − 0019»). «Ver las 56 casillas en una tabla» abre la tabla entera, ordenada por
número, con búsqueda por número o texto.

### 5.4 Conjunta (`#/ficha/carla-dani`) y comparativa (`#/comparativa/carla-dani`)

- La ficha conjunta cambia el héroe por `DecisionModalidad`: chip «El motor propone la conjunta», frase con la cifra,
  explicación del «por separado», ahorro en su caja, divergente (Conjunta, Por separado, y debajo cada individual).
- **Tres razones con su casilla:** reducción por tributación conjunta (0461), el descendiente entero (0513) y el
  mínimo del cónyuge sin rentas que se perdería (0511). **Cómo se eligen las razones: lo decide Opus en R6** (§9).
  Lo que **no** vale: ordenar por la diferencia de cada casilla entre conjunta y suma de individuales, porque la
  diferencia en una casilla de base, reducción o mínimo no son euros de cuota. **El efecto de cada razón se mide con
  el motor:** cuota de la conjunta con ese elemento y sin él (efecto marginal, en euros de cuota), y se enseñan las
  de mayor efecto, cada una con una frase escrita a mano por elemento, nunca generada.
- Bajo las razones, las casillas de la modalidad elegida, con selector «Conjunta · Carla · Dani».
- La comparativa completa: tres tarjetas (la favorable con anillo verde y chip «Más favorable») y la tabla Concepto
  · Casilla · Conjunta · cada individual · Por separado · Diferencia, con la columna de la conjunta tintada.

### 5.5 Vacíos, cargando y «Sin descripción»

- Vacío (`#/vacio`): ilustración de tres hojas hecha con CSS (sin imagen), frase del diseño P1 §2.5 y su acción.
- Cargando: filas esqueleto de la altura real con brillo; nada salta.
- Casilla sin texto en el diccionario: «● Texto oficial pendiente · por qué» en cursiva terciaria, punto ámbar; el
  «por qué» explica que no es cero ni error, solo falta el nombre oficial. El bloque cuenta «2 sin texto».
- Sin declarante: chip ámbar «Sin declarante» y avatar «?» discontinuo (regla 30: ningún literal que parezca nombre).

---

## 6. Microinteracciones, densidad, móvil y accesibilidad

- **Movimiento:** barras crecen desde su origen (`scaleX`, 0,8 s, `cubic-bezier(.2,.8,.2,1)`), cifras grandes
  suben 6 px y aparecen (0,45 s) con el valor final en el DOM desde el primer pintado, bloques se despliegan con `grid-template-rows` (0,28 s), la flecha de fila entra
  4 px, botón baja 1 px al pulsar. Todo se apaga con `prefers-reduced-motion`.
- **Cómodo / compacto** (`data-densidad`): filas 14 → 8 px, tarjetas 24 → 18 px, huecos 20 → 14 px, héroe 60 → 48 px,
  título 30 → 26 px. Compacto no quita nada.
- **Móvil (< 900 px):** sin lateral (botón de menú), miga solo con el último paso, búsqueda en icono, filas-tarjeta
  (avatar + nombre + resultado arriba; estado debajo), tarjetas de cifra en 2 × 2, pestañas con scroll, gráfico de 180 px, la explicación apila etiqueta-importe y
  barra, casillas en dos líneas (número · texto · importe; fórmula debajo), tablas anchas con scroll propio,
  `BarraResultadoMovil`. Sin scroll horizontal de página: **comprobado en las 28 capturas** (el script falla si
  `scrollWidth` pasa del ancho).
- **Teclado:** `/` busca, flechas recorren, `Intro` abre, `Esc` vuelve. Foco visible de 2 px en el tono de acción.
- **Lectores de pantalla:** la cifra héroe lleva `aria-label` completo («A devolver 416,28 €»); los gráficos son
  `role="img"` con su frase; las barras decorativas, `aria-hidden`.

---

## 7. La maqueta y sus capturas

`docs/conta/renta/maqueta/index.html` (159 KB, de ellos 70 KB la letra en base64). Se abre con doble clic. Las
capturas se hicieron con Playwright a escala 2, `reducedMotion: 'reduce'` (cifras ya en su valor final), sin
errores de consola y sin scroll horizontal. La barra fija del móvil se oculta en la captura de página entera (allí
saldría en medio) y se ve en las `*-movil-*-pantalla.png`. El script comprueba además que **ningún elemento** se
salga del ancho (la primera versión solo miraba el `scrollWidth`, y el `overflow: clip` del panel lo escondía:
así se cazó que las tarjetas de cifra se salían en el móvil).

Rama `capturas/renta/diseno-premium`, carpeta `docs/conta/capturas/renta/diseno-premium/`:

| Pantalla | Ordenador 1440 | Móvil 390 |
|---|---|---|
| Lista | `lista-pc-{claro,oscuro}-comodo`, `lista-pc-claro-compacto` | `lista-movil-{claro,oscuro}-comodo`, `lista-movil-claro-compacto` |
| Ficha individual | `ficha-pc-{claro,oscuro}-comodo`, `ficha-pc-claro-compacto` | `ficha-movil-{claro,oscuro}-comodo`, `ficha-movil-claro-compacto`, `ficha-movil-{claro,oscuro}-pantalla` |
| Ficha conjunta | `conjunta-pc-{claro,oscuro}-comodo` | `conjunta-movil-{claro,oscuro}-comodo`, `conjunta-movil-{claro,oscuro}-pantalla` |
| Comparativa | `comparativa-pc-{claro,oscuro}-comodo` | `comparativa-movil-{claro,oscuro}-comodo` |
| Vacío y cargando | `vacio-pc-{claro,oscuro}-comodo` | `vacio-movil-{claro,oscuro}-comodo` |

### 7.1 Comparación con los referentes, punto por punto

Como no he podido ver a ninguno (§1.1), **no afirmo que esté «a su altura»**: compruebo la maqueta contra los diez
principios, que sí tienen fuente.

| Principio | En la maqueta | Queda |
|---|---|---|
| v0 · neutros afinados | Zinc 50–950 sin tinte; el único color de superficie es el tinte verde del resultado | — |
| v0 · borde 1 px casi invisible, sombra mínima | `#E4E4E7` / `#27272A`; sombra `0 1px 2px rgba(0,0,0,.05)` | — |
| v0 · radios coherentes | 14 panel · 12 tarjeta · 8 control · 6 insignia | — |
| v0 · aire y jerarquía | Página de 1240 px, tarjetas de 20–24 px de relleno, cifra de 30 px en tarjetas y 60 px en el héroe | — |
| v0 · gráficos limpios | Área con curva monótona, degradado al 14 %, rejilla discontinua, cruz y globo al pasar | Con `recharts` en el código real (R3) |
| v0 · microinteracciones suaves | Pestañas con sombra al activarse, filas, flecha, despliegue, cifras que suben (sin contar) | Se ven abriendo la maqueta, no en captura |
| 1 La cifra manda | Resultado 60 px; tarjetas de cifra 30 px; ahorro de la conjunta en su caja | — |
| 2 Céntimos a media voz | Sí, en héroe, tarjetas y filas | — |
| 3 Tabulares y miles | Sí; formateador propio (`5.414,56`, `7.811,53`) | El código real necesita `useGrouping: 'always'` o el formateador propio |
| 4 Color semántico | Verde/ámbar/gris; ningún rojo; en la ficha, en color solo la cifra héroe (D2) | — |
| 5 El porqué | Cuenta en tres líneas, cascada, balanza, razones con casilla | Las razones necesitan regla (§9) |
| 6 Resumen primero | Bloques plegados; tabla detrás de un botón | — |
| 7 Pocos tokens, dos temas | 20 tokens por tema; oscuro revisado en captura | Derivarlos de la piel del CRM (R1) |
| 8 Profundidad suave | Papel cálido, sombra de 3 capas, bordes 1 px | — |
| 9 Movimiento que informa | Barras, cuenta, despliegue; apagado con `reduced-motion` | No se ve en captura: mirarlo abriendo la maqueta |
| 10 Lo que falta, con elegancia | «Texto oficial pendiente · por qué», «Sin calcular», «Sin declarante» | — |

---

## 8. Orden de construcción (PR pequeños, uno por sesión)

Zona: `src/modules/conta/renta/pantalla/`. Cada PR, con capturas 1440/390, claro/oscuro, cómodo/compacto, a su rama
`capturas/…`, y sus unitarias en `antes-de-subir.sh`. Ninguno toca el motor, la base, `App.tsx` ni `AppContext.tsx`.

| PR | Qué | Modelo | Tamaño | Depende de |
|---|---|---|---|---|
| **R1** | Letra (marco dentro de `.cx` y Geist en `.renta-marco`) y tokens `--r-*` zinc (§3.2); formateador de euros con miles siempre | Sonnet | S (~80 líneas) | P1 fusionada o sobre su rama |
| **R1b** | `MarcoEncajado` de Renta (panel, barra y alerta; sin lateral, ver §4), sin tocar el marco de Sumied ni `App.tsx` | Sonnet | S | R1 |
| **R2** | `Importe`, `ChipEstado`, `Avatar`/`AvatarPar` con sus unitarias (formato, signo, iniciales) | Sonnet | S–M | R1 |
| **R3** | Lista: `TarjetaCifra` ×4, `PestanasEstado`, filas nuevas y filas-tarjeta en móvil, **con los datos que existen**. `GraficoRitmo` (con `recharts`), tendencias y «Último cálculo» solo con declaraciones reales (`calculado_at`, `presentada_at`): llegan con P2/P3; en «Ejemplos inventados» no se pintan (§5.1) | Sonnet | M | R2 |
| **R4** | Ficha: `TarjetaResultado` y `ComoSeLlega` (cascada + balanza) desde la traza del motor; «Para revisar» | **Opus** el mapeo casilla → paso (½ sesión) y **Sonnet** la pieza | M | R2 |
| **R5** | `BloqueCasillas`, «Ver todas» con búsqueda, «Texto oficial pendiente», subnavegación fija | Sonnet | M | R4 |
| **R6** | `DecisionModalidad`, `Divergente`, razones (efecto marginal medido con el motor, §5.4) y la comparativa completa | **Opus** la regla de razones, **Sonnet** la pantalla | M | R5 |
| **R7** | Vacío ilustrado, esqueletos, movimiento con `reduced-motion`, `BarraResultadoMovil`, pase de teclado y lector | Sonnet | S | R3–R6 |

Prueba de cada PR: su zona y sus `.spec.ts`; R3 y R7 añaden la rápida de pantallas (`docs/conta/pruebas_de_un_pr.md`).
Ninguno cambia datos ni funciones: «Funciones a desplegar a mano: ninguna» en los dos grupos.

---

## 9. A COMPROBAR y decisiones de Julio

**A COMPROBAR**

1. ~~**Pantallas por dentro de las apps de renta**~~ — Julio decide seguir sin ellas (D3). (§1.1): las webs abiertas el 16/12 no enseñan resultado, desglose
   ni comparativa. Hace falta captura de TaxDown, Taxfix, a3asesor | ren y Renta WEB por dentro (Julio o cuenta de
   prueba), solo para uso interno. Stripe y Linear necesitan además los hosts de sus hojas de estilo.
2. **Bloques y casilla clave de cada bloque** (§5.3) contra el diccionario de casillas 2025 de la AEAT, cuando esté
   en `conta_renta_casilla`; hasta entonces, contra `motor/calcular.ts`. Las casillas 0003, 0013, 0022, 0025, 0027,
   0029, 0031, 0435, 0505, 0532 y 0533 de la maqueta son **de relleno** (texto e importe inventados).
3. ~~**Qué pasos de «Cómo se llega» salen de qué casillas**~~ — cerrado en R4 (§5.2 bis): la hipótesis «cuota = 0587,
   pagado = 0609» fallaba con SMI (E5) y maternidad (E6); cuota = 0595 y a favor = 0609 + 0611 + 0613 + 0660. Queda
   pasarlo por la muestra real (`RENTA_MUESTRA`).
4. **Regla de las tres razones** de la conjunta: efecto marginal en cuota medido con el motor; el detalle lo decide
   Opus en R6 (§5.4).
5. **Tipo efectivo** = cuota líquida ÷ ingresos íntegros (propuesto); otros despachos lo calculan sobre base.
6. ~~**Datos del gráfico «Ritmo de la campaña»**~~ — cerrado: `conta_renta_declaracion.presentada_at` y
   `conta_renta_calculo.calculado_at` (migración `20261210T2150_r02_renta_tablas.sql`). Queda confirmarlo en
   `information_schema` de producción al construirlo (regla 5).
7. **El marco encajado** cambia el aspecto del marco solo dentro de Renta; si Julio lo quiere en todo Sumied, es
   otro encargo (toca el esqueleto común).

**Decisiones (16/12/2026)** — D1, D2 y D4, de la coordinadora por delegación de Julio; D3, de Julio.

- D1. **Dirección:** zinc neutro al estilo v0 + Geist, verde/ámbar sin rojo, explicación en tres pasos. *Hecho en la
  maqueta.*
- D2. **Cifra héroe en color** (verde devolver / ámbar ingresar), y el resto en tinta y gris para que sea lo único que
  destaque, por impacto comercial. *Hecho en la maqueta y en §3.3, con contraste AA medido.*
- D3. **Sin capturas de las apps de renta por dentro.** El diseño del resultado, el desglose y la conjunta se queda
  con lo de §1 y los diez principios.
- D4. **R1 dentro de la P1** antes de fusionarla. *Hecho:* #1239 fusionado en `renta/pantalla-1-ejemplos`
  (`f551fbed`).
