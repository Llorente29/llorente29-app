// src/modules/conta/mapa/tipos.ts
//
// NAV1 · Los tipos del mapa único de pantallas (plan NAV, 18/12): una `Pantalla` se declara una vez, como dato, en
// mapa/pantallas.ts, con sus `Colocacion`es (dónde tiene botón). Los tipos de la cinta (Boton, Grupo, PestanaCinta, Modulo,
// EntradaPersona) vivían en nucleo/mapa.ts, que los reexporta: ningún consumidor cambia su import. Núcleo puro, sin React.

import type { IconoNucleo } from '@/modules/conta/nucleo/iconos'
import type { IconoMacizo } from '@/modules/conta/nucleo/iconosMacizos'
import type { Condicion, Interruptor } from './condiciones'

export type IdModulo = 'contabilidad' | 'facturacion' | 'impuestos' | 'personal' | 'despacho' | 'administracion' | 'crm' | 'renta'

// ── La cinta: lo que se pinta (calculado del mapa) ──────────────────────────

export interface Boton {
  id: string
  etiqueta: string
  icono: IconoNucleo
  /** A dónde lleva, relativa al módulo (con su consulta); o qué hace. */
  ruta: string | null
  accion?: 'buscar'
  /** Las direcciones que son suyas (gana la más larga). */
  prefijos: string[]
  solo?: Condicion
  /** Sale si la empresa o la cuenta cumple ALGUNA (Importación empresa: asesoría o gestoría). */
  soloAlguna?: Condicion[]
  interruptor?: Interruptor
  /** La clave de su contador (esqueleto/contadoresPestanas.ts), si lo lleva. */
  contador?: string
  /** El nombre de la pestaña de trabajo cuando está abierta su pantalla. */
  pestana?: string
  /** Solo fuera de producción (la muestra del diseño). */
  pruebas?: boolean
  /** Sale aquí, pero su sitio de verdad es otro. */
  atajo?: boolean
  /** Con `?ver=`: solo es suyo si la dirección lo pide (Contactos). */
  ver?: string
  /** «Llega en …» (Laboral): lo que aún no existe y dice cuándo. */
  llega?: string
  /** K13r · Pequeño, como los de ERP10 que van de dos en dos en una columna (icono y nombre al lado); si no, grande (el icono y el nombre debajo). */
  chico?: boolean
  /** K13r · Lo que ERP10 tiene y Sumied aún no (Julio, 05/12): sale en su sitio, apagado; no lleva a ninguna parte. */
  apagado?: boolean
  /** Permisos (05/12): apagado porque quien entra no tiene acceso (no porque falte en Sumied). */
  sinPermiso?: boolean
  /** 19s · Su icono macizo (iconosMacizos.tsx), en las pestañas que ya lo tienen (Asientos y Definiciones); si no, el de línea. */
  macizo?: IconoMacizo
  /** E4 · El nombre en dos líneas debajo del icono, como ERP10 («Balance / oficial», «E-Facturas / expedidas»). */
  dosLineas?: boolean
  /** E4 · Solo es suyo su prefijo tal cual (la lista), no lo que cuelga de él (las fichas, de otro botón). */
  exacto?: boolean
  /** E6p (Julio, 08/12) · Si la fila no cabe, este botón pasa a «Más ▾» ANTES que los demás: lo de menos uso. El 1, el primero.
   *  Los que no lo llevan pasan después, del último al primero, como siempre. */
  aMasAntes?: number
  /** E6p (Julio, 08/12) · Nunca pasa a «Más ▾»: lo que vende Sumied («Análisis») se ve siempre en su pestaña. */
  siempreALaVista?: boolean
}

export interface Grupo { titulo: string; botones: Boton[] }

export interface PestanaCinta {
  id: string
  etiqueta: string
  grupos: Grupo[]
  interruptor?: Interruptor
  /** AUT1 · Sale solo si la empresa cumple esto: «plan_general» (sociedades) o «estimacion» (autónomos, como ERP10). */
  solo?: Condicion
}

export interface Modulo {
  id: IdModulo
  etiqueta: string
  /** K13r · Su letra y su nombre en la barra de la izquierda, como ERP10 (maqueta 17d). */
  letra: string
  nombreErp10: string
  icono: IconoNucleo
  pestanas: PestanaCinta[]
  interruptor?: Interruptor
  /** M130 · Sale también sin su interruptor si la empresa cumple esto (Obligaciones con estimación: el 130). */
  oSi?: Condicion
  /** Sale si la empresa o la cuenta cumple ALGUNA (Despacho: asesoría o gestoría). */
  soloAlguna?: Condicion[]
}

export interface EntradaPersona { id: string; etiqueta: string; ruta: string; prefijos: string[]; hueco?: boolean; solo?: Condicion }

// ── El mapa: el dato ────────────────────────────────────────────────────────

/** apagado = lo de ERP10 que Sumied aún no tiene (y el «Sin favoritos» del marco). */
export type TipoPantalla = 'pantalla' | 'accion' | 'ficha' | 'apagado' | 'redireccion' | 'interna'

/** Quién la ve: lo que antes decían `solo`, `soloAlguna`, `interruptor` y `pruebas` de cada botón. */
export interface Ve { solo?: Condicion; soloAlguna?: Condicion[]; interruptor?: Interruptor; pruebas?: true }

export interface Pantalla {
  /** Único en todo el mapa. Es el `id` que tenía su botón de la cinta (las ventanas guardadas y `data-boton` siguen valiendo). */
  id: string
  tipo: TipoPantalla
  /** Su nombre propio: el del botón de la cinta si lo tiene. */
  nombre: string
  /** Relativa a /conta, con su consulta; null en apagado y en la acción «buscar». */
  ruta: string | null
  hace?: 'buscar'
  prefijos: string[]
  exacto?: true
  ver?: string
  icono?: IconoNucleo
  pestanaTrabajo?: string
  contador?: string
  ve?: Ve
  /** «Llega en…» de Laboral y el «hueco» de Ajustes: existe, pero aún no. */
  aunNo?: string
  sinonimos?: readonly string[]
  /** Opcional en NAV1; NAV3 lo hace obligatorio y lo enseña en Ctrl K. */
  queHace?: string
  /** Dónde tiene botón. Vacío solo con `sinBoton` (NAV1b). */
  en: Colocacion[]
  /** Tipo ficha: ids de las pantallas que la abren (NAV1b). */
  desde?: string[]
  /** NAV1b. */
  sinBoton?: { lista: 'EXCEPCIONES' | 'SOLO_POR_BUSCADOR'; motivo: string }
  /** Solo en leidas.ts: de qué lista de su sitio sale. */
  origen?: 'crm/menu.ts' | 'renta/menu.ts' | 'esqueleto/laboral.ts'
}

/** `id` y `etiqueta`: los que esa lista usaba, si difieren de los de la pantalla. */
type Base = { orden: number; id?: string; etiqueta?: string }

// NAV1b añade las colocaciones `libros` y `bancos` (navegación dentro de su pantalla, no cuentan como entrada).
export type Colocacion =
  | (Base & {
      menu: 'cinta'; modulo: IdModulo; pestana: string; grupo: string
      atajo?: true; icono?: IconoNucleo; chico?: true; macizo?: IconoMacizo; dosLineas?: true; aMasAntes?: number; siempreALaVista?: true
    })
  | (Base & { menu: 'persona' })
  | (Base & { menu: 'ajustes'; grupo: string })

/** Cuentan como entrada (botón visible, regla de NAV0) las colocaciones de la cinta, de la persona y de Ajustes. */
export const MENUS_QUE_CUENTAN: readonly Colocacion['menu'][] = ['cinta', 'persona', 'ajustes']
