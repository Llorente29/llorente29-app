// src/modules/conta/crm/clientes/ficha/v4/momentosReales.ts
//
// Ficha v4 con datos reales (19/12) · La actividad de un cliente real recién importado eran nueve «Creada en Bitrix24: …» y
// un «Cambio en Bitrix24: el paso». Dos arreglos, PUROS (tests/unit/modules/conta/crm/fichaV4DatosReales.test.ts):
//   · el ruido de importación (lo que viene de la copia de Bitrix24) se pliega en UNA línea, «Importado de Bitrix24 · 9
//     elementos», que se despliega al pulsarla; con el filtro «Bitrix24» se ve tal cual (regla 7: ordena, no esconde);
//   · lo que pasa de verdad y ya está en la base entra en la línea de tiempo: las notas de cargo (conta_recibo, solo se
//     leen) y las facturas de DiezREC y de Sumied (las que ya lee Cobros: useCobrosFicha). Los correos y las devoluciones
//     del cobro ya entraban (C7b3); las notas, llamadas, WhatsApp y correos de la ficha, también.
import type { Momento } from '@/modules/conta/crm/clientes/ficha/modelo'
import type { FacturaFila } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { eur2 } from '@/modules/conta/crm/clientes/ficha/modeloContratado'

export interface ImportacionPlegada { importados: Momento[]; resto: Momento[] }

/**
 * Aparta SOLO lo que dejó la copia al importar (origen copia_bitrix con accion «creada»: m.importado). Un cambio de verdad
 * en Bitrix24 (otro paso, otro responsable) no es ruido y queda a la vista (D4, 19/12). Desplegado, no se aparta nada.
 */
export function plegarImportacion(momentos: readonly Momento[], desplegado: boolean): ImportacionPlegada {
  if (desplegado) return { importados: [], resto: [...momentos] }
  return { importados: momentos.filter((m) => m.importado), resto: momentos.filter((m) => !m.importado) }
}

/**
 * Los campos TÉCNICOS de una ficha (20/12, coordinadora): claves e ids internos que no dicen nada a una persona. Un cambio que
 * solo toca estos no es actividad («Cambio en Bitrix24: externo_id» al corregir la clave de la copia). La lista es explícita:
 * un campo nuevo no se aparta hasta que se añade aquí.
 */
export const CAMPOS_TECNICOS: readonly string[] = ['externo_id', 'externo_crm', 'externo_url', 'id', 'account_id', 'objeto_id', 'embudo_id', 'party_id', 'huella', 'proyectado_huella', 'leido_at', 'updated_at']

/** Fuera los cambios que solo tocan campos técnicos. Un cambio que toca además un campo de verdad (el paso) se queda entero. */
export function sinCambiosTecnicos(momentos: readonly Momento[]): Momento[] {
  return momentos.filter((m) => !(m.campos && m.campos.length > 0 && m.campos.every((c) => CAMPOS_TECNICOS.includes(c))))
}

const pl = (n: number, uno: string, varios: string) => `${n.toLocaleString('es-ES')} ${n === 1 ? uno : varios}`
const diaMes = (iso: string) => { const [, m, d] = iso.slice(0, 10).split('-'); return `${Number(d)}/${Number(m)}` }

/** «Importado de Bitrix24 · 9 elementos · del 2/12 al 15/12». */
export function fraseImportacion(importados: readonly Momento[]): string {
  const dias = importados.map((m) => m.at.slice(0, 10)).sort()
  const cuando = dias.length ? (dias[0] === dias[dias.length - 1] ? ` · el ${diaMes(dias[0])}` : ` · del ${diaMes(dias[0])} al ${diaMes(dias[dias.length - 1])}`) : ''
  return `Importado de Bitrix24 · ${pl(importados.length, 'elemento', 'elementos')}${cuando}`
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const ESTADO: Record<string, string> = {
  preparado: 'preparada', enviado: 'enviada al banco', en_espera: 'en espera', cobrado: 'cobrada', confirmado: 'cobrada',
  devuelto: 'devuelta', retrocedido: 'devuelta', fallido: 'fallida',
}

/** Lo que se usa de una nota de cargo guardada (NotaGuardada de notaDeCargo/modeloNota.ts). */
export interface NotaMomento { company_id: string; mes: string; numero: string | null; estado: string; total_cent: number; cobrar_cent: number | null; preparado_at?: string | null; emitida_at?: string | null }

/** Una nota de cargo por momento (las canceladas no). Va al día en que se emitió o, sin emitir, al que se preparó. */
export function momentosDeNotas(notas: readonly NotaMomento[]): Momento[] {
  return notas.filter((n) => n.estado !== 'cancelado' && (n.emitida_at || n.preparado_at)).map((n): Momento => {
    const [a, m] = n.mes.split('-').map(Number)
    const que = `${MESES[(m ?? 1) - 1] ?? n.mes}${a ? ` de ${a}` : ''}`
    return {
      id: `nota-cargo:${n.company_id}:${n.mes}`, at: (n.emitida_at || n.preparado_at)!, clase: 'cobro',
      titulo: `Nota de cargo de ${que}${n.numero ? ` · ${n.numero}` : ''}`,
      texto: `${eur2(n.cobrar_cent ?? n.total_cent)} · ${ESTADO[n.estado] ?? n.estado.replace(/_/g, ' ')}`, de: null, llano: true,
    }
  })
}

/**
 * Una factura (DiezREC o Sumied) por momento, en su fecha. Revisión 2 (20/12) · Bajo el título, una línea llana como la
 * maqueta: «185,00 € · domiciliación» (la forma de cobro del cliente, la de su columna); sin ella, sus conceptos.
 */
export function momentosDeFacturas(facturas: readonly FacturaFila[], formaCobro: string | null = null): Momento[] {
  const forma = formaCobro?.trim() ? formaCobro.trim().toLocaleLowerCase('es') : null
  return facturas.filter((f) => !!f.fecha).map((f): Momento => ({
    id: `factura:${f.clave}`, at: `${f.fecha!.slice(0, 10)}T12:00:00Z`, clase: 'documento',
    titulo: `Factura ${f.numero} · ${f.origen === 'Cegid' ? 'DiezREC' : 'Sumied'}`,
    texto: [eur2(f.totalCent), forma ?? f.conceptos].filter(Boolean).join(' · '), de: f.conceptos, llano: true,
  }))
}

/**
 * Revisión 2 (20/12) · La píldora «Bitrix24 N» de Actividad sale solo si hay algo de Bitrix24 que NO sea la importación: con
 * solo lo importado, la línea plegada «Importado de Bitrix24 · 9» ya lo dice, y la píldora lo repetía.
 */
export const hayBitrixAparte = (momentos: readonly Momento[]): boolean => momentos.some((m) => m.clase === 'crm' && !m.importado)
