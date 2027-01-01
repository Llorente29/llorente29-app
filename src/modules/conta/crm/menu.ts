// src/modules/conta/crm/menu.ts
//
// CRM07 (Julio, 12/12) · El CRM en el menú: quién lo ve.
//
// DOS LLAVES (Julio, 01/01/2027: el CRM se contrata aparte):
//
//   · La CUENTA lo tiene contratado: feature_flags `conta_crm`, que se cambia en la administración de la plataforma. Sin
//     fila, encendido en un despacho (las cuentas que llevan clientes) y apagado en las demás. Lo mismo dice la base
//     (_conta_crm_de_serie). Apagarlo no borra nada.
//   · La PERSONA puede quitarlo de su menú: `sumied_crm` en su perfil (user_metadata), con `?crm=apagado`; vuelve con
//     `?crm=encendido`. No lo enciende en una cuenta que no lo tiene contratado.
//   · Las rutas siguen montadas siempre y las protege la RLS: sin contratar, enseñan un aviso (contrato/SegunContrato.tsx).
//   · El nombre que se ve sale de MARCA_CRM (decisión de Julio, 12/12: el CRM podrá llevar marca propia). Desde el 26/12 se
//     llama Nexo; se cambia aquí y cambia en todos los menús a la vez. Las direcciones siguen siendo `crm`.
//
// Núcleo puro: se prueba sin base ni navegador (tests/unit/modules/conta/crm/menu.test.ts).

export type EstadoCrm = 'encendido' | 'apagado'

/** La clave en el perfil de la persona (user_metadata de su usuario). */
export const CLAVE_PERFIL_CRM = 'sumied_crm'
/** La clave en este navegador (para que no parpadee al entrar, y sin sesión). */
export const CLAVE_NAVEGADOR_CRM = 'sumied.crm'
/** El parámetro de la dirección que lo enciende (`encendido`) o lo apaga (`apagado`). */
export const PARAMETRO_CRM = 'crm'

/** El interruptor de la cuenta (feature_flags): el CRM contratado. */
export const INTERRUPTOR_CRM = 'conta_crm'

/** ¿Lo tiene contratado la cuenta? Lo que diga su interruptor; sin fila (null), si es un despacho. */
export const crmContratado = (interruptor: boolean | null, despacho: boolean): boolean => interruptor ?? despacho

/** ¿Sale en el menú? Contratado y sin que la persona lo haya quitado. Si es lo único contratado, no se puede quitar. */
export const crmSale = ({ contratado, persona, soloCrm = false }: { contratado: boolean; persona: EstadoCrm | null; soloCrm?: boolean }): boolean =>
  contratado && (soloCrm || persona !== 'apagado')

/** El nombre del CRM en el menú. Un solo sitio para la marca. */
export const MARCA_CRM = { nombre: 'Nexo', letra: 'R' } as const

const esEstado = (v: unknown): v is EstadoCrm => v === 'encendido' || v === 'apagado'

/** Lo que pide la dirección (`?crm=encendido` / `?crm=apagado`), o null si no dice nada que valga. */
export function crmDeLaDireccion(search: string): EstadoCrm | null {
  const v = new URLSearchParams(search).get(PARAMETRO_CRM)
  return esEstado(v) ? v : null
}

/** Lo que ha dicho la persona: manda la dirección (y se guarda); luego el perfil; luego este navegador. null: nada. */
export function crmQueVale({ direccion, perfil, navegador }: { direccion: unknown; perfil: unknown; navegador: unknown }): EstadoCrm | null {
  if (esEstado(direccion)) return direccion
  if (esEstado(perfil)) return perfil
  if (esEstado(navegador)) return navegador
  return null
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
  { id: 'bandeja', etiqueta: 'Conversaciones', ruta: 'crm', prefijos: ['crm'], exacto: true },
  { id: 'tareas', etiqueta: 'Tareas', ruta: 'crm/tareas', prefijos: ['crm/tareas'] },
  // RECL1 · Lo que se les ha pedido a los clientes, qué falta y los recordatorios que lo reclaman solos.
  { id: 'documentosPedidos', etiqueta: 'Documentos pedidos', ruta: 'crm/documentos', prefijos: ['crm/documentos'] },
  // EMB1 · Los embudos juntos, uno por pestaña: Constituciones (CIR1) y Cobros (C7a, con la cobranza de fin de mes en sus
  // ajustes). Las direcciones de antes, crm/constituciones y crm/cobros, llevan a su pestaña.
  { id: 'embudos', etiqueta: 'Embudos', ruta: 'crm/embudos', prefijos: ['crm/embudos', 'crm/constituciones', 'crm/cobros'] },
  // CRM20 · El chat interno del equipo (directos, grupos y departamentos), con el espacio de cada departamento.
  { id: 'chat', etiqueta: 'Chat del equipo', ruta: 'crm/chat', prefijos: ['crm/chat'] },
  // IAN4 · Agentes: preguntar lo que sea del despacho y pedir informes, sin salir de Sumied.
  { id: 'agentes', etiqueta: 'Agentes', ruta: 'crm/agentes', prefijos: ['crm/agentes'] },
  // La misma pantalla que Bandeja, en su otra pestaña: no es dueña de ninguna dirección (se marca Bandeja).
  // CRM11 (mapa del CRM, regla 3): es la pantalla de prueba del motor y no se enseña en el menú; las fichas y los
  // embudos de verdad llegan en los módulos 4 y 5.
  { id: 'motor', etiqueta: 'Fichas y reglas', ruta: 'crm?vista=motor', prefijos: [], enMenu: false },
  // IND0 · Dirección › Indicadores: el panel del primer año (docs/conta/despacho/indicadores_diseno_v2.md §5.2).
  { id: 'indicadores', etiqueta: 'Indicadores', ruta: 'crm/indicadores', prefijos: ['crm/indicadores'] },
  { id: 'informes', etiqueta: 'Informes', ruta: 'crm/informes', prefijos: ['crm/informes'] },
  { id: 'equipo', etiqueta: 'Personas del despacho', ruta: 'crm/equipo', prefijos: ['crm/equipo'] },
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
