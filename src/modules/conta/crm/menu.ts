// src/modules/conta/crm/menu.ts
//
// CRM07 (Julio, 12/12) · El CRM en el menú, solo para quien lo tiene encendido.
//
// POR PERSONA, como el «aspecto nuevo» (piel/aspecto.ts): va en el PERFIL de la persona (user_metadata de su usuario,
// `sumied_crm`), no en feature_flags (que es de la cuenta: Julio entra en la de QBO y QBO aún no lo tiene que ver) ni en
// conta_user_pref (pediría una columna y SQL). Sigue a la persona de un ordenador a otro y en todas sus cuentas; nadie
// más lo ve; no hace falta tanda.
//
//   · Apagado de fábrica para todos.
//   · Se enciende entrando una vez por `…/conta/crm?crm=encendido` (queda guardado en el perfil) y se apaga con
//     `?crm=apagado`. Las rutas del CRM siguen montadas siempre y las protege la RLS: esto solo decide si sale en el menú.
//   · El nombre que se ve sale de MARCA_CRM (decisión de Julio, 12/12: el CRM podrá llevar marca propia). Hoy, «CRM»;
//     cuando haya marca, se cambia aquí (o pasa a leerse de un ajuste) y cambia en los dos marcos a la vez.
//
// Núcleo puro: se prueba sin base ni navegador (tests/unit/modules/conta/crm/menu.test.ts).

export type EstadoCrm = 'encendido' | 'apagado'

/** La clave en el perfil de la persona (user_metadata de su usuario). */
export const CLAVE_PERFIL_CRM = 'sumied_crm'
/** La clave en este navegador (para que no parpadee al entrar, y sin sesión). */
export const CLAVE_NAVEGADOR_CRM = 'sumied.crm'
/** El parámetro de la dirección que lo enciende (`encendido`) o lo apaga (`apagado`). */
export const PARAMETRO_CRM = 'crm'

/** De fábrica, para todos: apagado (Julio, 12/12: nadie más ve cambios hasta que él lo decida). */
export const CRM_DE_FABRICA: EstadoCrm = 'apagado'

/** El nombre del CRM en el menú. Un solo sitio para la marca. */
export const MARCA_CRM = { nombre: 'CRM', letra: 'R' } as const

const esEstado = (v: unknown): v is EstadoCrm => v === 'encendido' || v === 'apagado'

/** Lo que pide la dirección (`?crm=encendido` / `?crm=apagado`), o null si no dice nada que valga. */
export function crmDeLaDireccion(search: string): EstadoCrm | null {
  const v = new URLSearchParams(search).get(PARAMETRO_CRM)
  return esEstado(v) ? v : null
}

/** Lo que vale: manda la dirección (y se guarda); luego el perfil; si no dice nada, este navegador; si no, de fábrica. */
export function crmQueVale({ direccion, perfil, navegador }: { direccion: unknown; perfil: unknown; navegador: unknown }): EstadoCrm {
  if (esEstado(direccion)) return direccion
  if (esEstado(perfil)) return perfil
  if (esEstado(navegador)) return navegador
  return CRM_DE_FABRICA
}

/** Una página del CRM en el menú. Las rutas, relativas al módulo de contabilidad (las de module.tsx). */
export interface PaginaCrm {
  id: string; etiqueta: string; ruta: string; prefijos: string[]; exacto?: boolean
  /** CRM11 · false: la pantalla sigue en su dirección (para pruebas), pero no sale en ningún menú. */
  enMenu?: boolean
}

/**
 * Las pantallas del CRM que ya existen, en el orden en que se usan. CRM12 (mapa, módulo 1): «Hoy» es la pantalla de
 * entrada (la primera: es a la que lleva «CRM» desde Sumied). «Bandeja» sigue en `crm` (con la bandeja de correo y
 * WhatsApp, sus ajustes y el número inteligente dentro); «Motor» es su otra pestaña (`?vista=motor`).
 */
export const PAGINAS_CRM: readonly PaginaCrm[] = [
  { id: 'hoy', etiqueta: 'Hoy', ruta: 'crm/hoy', prefijos: ['crm/hoy'] },
  // CRM22 · La lista de clientes (módulo 3, Fichas): una fila por cliente con su estado estimado.
  { id: 'clientes', etiqueta: 'Clientes', ruta: 'crm/clientes', prefijos: ['crm/clientes'] },
  { id: 'bandeja', etiqueta: 'Bandeja', ruta: 'crm', prefijos: ['crm'], exacto: true },
  { id: 'tareas', etiqueta: 'Tareas', ruta: 'crm/tareas', prefijos: ['crm/tareas'] },
  // CIR1 · El tablero de constituciones de sociedades por CIRCE.
  { id: 'constituciones', etiqueta: 'Constituciones', ruta: 'crm/constituciones', prefijos: ['crm/constituciones'] },
  // CRM20 · El chat interno del equipo (directos, grupos y departamentos), con el espacio de cada departamento.
  { id: 'chat', etiqueta: 'Chat', ruta: 'crm/chat', prefijos: ['crm/chat'] },
  // IAN4 · Agentes: preguntar lo que sea del despacho y pedir informes, sin salir de Sumied.
  { id: 'agentes', etiqueta: 'Agentes', ruta: 'crm/agentes', prefijos: ['crm/agentes'] },
  // La misma pantalla que Bandeja, en su otra pestaña: no es dueña de ninguna dirección (se marca Bandeja).
  // CRM11 (mapa del CRM, regla 3): es la pantalla de prueba del motor y no se enseña en el menú; las fichas y los
  // embudos de verdad llegan en los módulos 4 y 5.
  { id: 'motor', etiqueta: 'Fichas y reglas', ruta: 'crm?vista=motor', prefijos: [], enMenu: false },
  // C7a · El embudo «Cobros» (una tarjeta por nota de cargo, se mueve sola) y la tarjeta «Cobranza de fin de mes».
  // Sale en el menú como «Cobros y cobranza» (a Julio le costaba encontrarla).
  { id: 'cobros', etiqueta: 'Cobros y cobranza', ruta: 'crm/cobros', prefijos: ['crm/cobros'] },
  // IND0 · Dirección › Indicadores: el panel del primer año (docs/conta/despacho/indicadores_diseno_v2.md §5.2).
  { id: 'indicadores', etiqueta: 'Indicadores', ruta: 'crm/indicadores', prefijos: ['crm/indicadores'] },
  { id: 'informes', etiqueta: 'Informes', ruta: 'crm/informes', prefijos: ['crm/informes'] },
  { id: 'equipo', etiqueta: 'Equipo', ruta: 'crm/equipo', prefijos: ['crm/equipo'] },
  { id: 'copiaBitrix', etiqueta: 'Copia de Bitrix24', ruta: 'crm/copia-bitrix', prefijos: ['crm/copia-bitrix'] },
  // CRMREP · Por qué las tareas salen sin responsable y cómo se arregla: el reparto, crear e invitar usuarios y unir
  // duplicados. Sale en el menú como «Reparto y usuarios».
  { id: 'responsablesBitrix', etiqueta: 'Reparto y usuarios', ruta: 'crm/responsables-bitrix', prefijos: ['crm/responsables-bitrix'] },
  // T1 (diseño de plantillas, §6.1) · «CRM › Ajustes › Plantillas»: la biblioteca de plantillas, con la pestaña Tareas. Se
  // llega también desde Tareas › Nueva tarea › «Gestionar plantillas». Pasa al mapa único con el resto del CRM en NAV3.
  { id: 'plantillas', etiqueta: 'Plantillas', ruta: 'crm/plantillas', prefijos: ['crm/plantillas'] },
]

/** CRM11 · Las que salen en los menús (el del CRM y la cinta de Sumied). */
export const PAGINAS_CRM_EN_MENU: readonly PaginaCrm[] = PAGINAS_CRM.filter((p) => p.enMenu !== false)
