// src/modules/conta/despacho/porConfirmar.ts
//
// AUT3 (27/12) · Lo que el alta en bloque puso de serie en las fichas de los autónomos y no cuadra con los libros de ERP10: un alquiler con
// retención y la ficha sin el modelo 115, el IVA de caja, la prorrata o el recargo que la ficha no lleva… Se rellenó sin avisar (Julio,
// 27/12). PURO: compara lo leído (conta_semaforo_autonomo) con la ficha (company_tax_profile) y no cambia nada: lo decide una persona.
// Primero el alquiler sin 115, por los plazos de enero. Regla 7: no se esconde nada; lo que una persona ya miró, al final.

import type { FilaAutonomo, Marca, SituacionMarcable } from '@/modules/conta/despacho/semaforo'

export type FichaImpuestos = {
  id: string; nif: string | null; activa: boolean; regimen: string | null; modelos: string[]
  caja: boolean; prorrata: boolean; recargo: boolean
}
export type Motivo = { clave: string; situacion: SituacionMarcable; texto: string; detalle: string; mirado: Marca | null }
export type PorConfirmar = { codigo: string; nombre: string | null; empresa: string; motivos: Motivo[]; tramo: number }

type Regla = { clave: string; situacion: SituacionMarcable; texto: string; delAnio: boolean; falta: (f: FichaImpuestos) => boolean }
const sinModelo = (m: string) => (f: FichaImpuestos) => !f.modelos.includes(m)
/** En orden de urgencia: es el orden de la lista. */
const REGLAS: readonly Regla[] = [
  { clave: '115', situacion: 'alquiler_paga', texto: 'Alquiler sin modelo 115', delAnio: true, falta: sinModelo('115') },
  { clave: '111-profesionales', situacion: 'profesionales_paga', texto: 'Paga a profesionales sin modelo 111', delAnio: true, falta: sinModelo('111') },
  { clave: '111-trabajadores', situacion: 'trabajadores', texto: 'Sueldos sin modelo 111', delAnio: true, falta: sinModelo('111') },
  { clave: '349-compras', situacion: 'ue_compras', texto: 'Compras en la UE sin modelo 349', delAnio: true, falta: sinModelo('349') },
  { clave: '349-ventas', situacion: 'ue_ventas', texto: 'Ventas en la UE sin modelo 349', delAnio: true, falta: sinModelo('349') },
  { clave: 'recargo', situacion: 'recargo', texto: 'Recargo de equivalencia', delAnio: false, falta: (f) => !f.recargo },
  { clave: 'prorrata', situacion: 'prorrata', texto: 'Prorrata', delAnio: false, falta: (f) => !f.prorrata },
  { clave: 'caja', situacion: 'caja', texto: 'Criterio de caja', delAnio: false, falta: (f) => !f.caja },
]

const nifClave = (x: string | null) => (x ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

/** La ficha de Sumied de cada autónomo del semáforo: por su empresa en la lista del despacho y, si no, por su NIF. */
export function fichaDe(f: FilaAutonomo, fichas: readonly FichaImpuestos[], empresaDeCodigo: Readonly<Record<string, string>>): FichaImpuestos | null {
  const id = empresaDeCodigo[f.codigo]
  const nif = nifClave(f.nif)
  return (id ? fichas.find((x) => x.id === id) : undefined) ?? (nif ? fichas.find((x) => nifClave(x.nif) === nif) : undefined) ?? null
}

/** Los autónomos dados de alta y activos cuya ficha no dice algo que ERP10 sí tiene, y los que llevan la simplificada puesta de serie. */
export function porConfirmar(filas: readonly FilaAutonomo[], fichas: readonly FichaImpuestos[], empresaDeCodigo: Readonly<Record<string, string>>, marcas: readonly Marca[], anio: number):
  { lista: PorConfirmar[]; simplificada: PorConfirmar[] } {
  const lista: PorConfirmar[] = []
  const simplificada: PorConfirmar[] = []
  for (const f of filas) {
    if (f.quitado_en) continue
    const ficha = fichaDe(f, fichas, empresaDeCodigo)
    if (!ficha?.activa) continue
    const base = { codigo: f.codigo, nombre: f.nombre, empresa: ficha.id, tramo: f.lectura?.actividad?.tramo ?? -1 }
    const motivos = REGLAS.flatMap((r): Motivo[] => {
      const ev = f.lectura?.evidencias?.[r.situacion]
      const n = r.delAnio ? ev?.por_ejercicio?.[String(anio)] ?? 0 : ev?.n ?? 0
      // Un proveedor suyo en criterio de caja no lo pone a él.
      if (!ev || n <= 0 || !r.falta(ficha) || (r.situacion === 'caja' && ev.solo_proveedor === true)) return []
      const marca = marcas.find((m) => m.codigo === f.codigo && m.situacion === r.situacion && m.valor === 'no') ?? null
      return [{ clave: r.clave, situacion: r.situacion, texto: r.texto, detalle: `${n} ${n === 1 ? 'documento' : 'documentos'} en ERP10${r.delAnio ? ` en ${anio}` : ''}`, mirado: marca }]
    })
    if (motivos.length) lista.push({ ...base, motivos })
    if (ficha.regimen === 'directa_simplificada') simplificada.push({ ...base, motivos: [] })
  }
  const peso = (x: PorConfirmar) => {
    const i = REGLAS.findIndex((r) => x.motivos.some((m) => m.clave === r.clave && !m.mirado))
    return i < 0 ? REGLAS.length : i
  }
  const porTamano = (a: PorConfirmar, b: PorConfirmar) => b.tramo - a.tramo || Number(a.codigo) - Number(b.codigo) || a.codigo.localeCompare(b.codigo)
  return { lista: lista.sort((a, b) => peso(a) - peso(b) || porTamano(a, b)), simplificada: simplificada.sort(porTamano) }
}

/** «Alquiler sin modelo 115: 12 · Recargo de equivalencia: 3»: cuántos esperan de cada cosa, sin lo ya mirado. */
export function cuentaPorMotivo(lista: readonly PorConfirmar[]): { texto: string; n: number }[] {
  return REGLAS.map((r) => ({ texto: r.texto, n: lista.filter((x) => x.motivos.some((m) => m.clave === r.clave && !m.mirado)).length })).filter((x) => x.n > 0)
}

/** El plazo del 115 más cercano (el día 20 tras cada trimestre), si faltan 45 días o menos. */
export function avisoDePlazo(hoy: Date): string | null {
  const dia = hoy.toISOString().slice(0, 10)
  const a = hoy.getUTCFullYear()
  const plazo = [`${a}-01-20`, `${a}-04-20`, `${a}-07-20`, `${a}-10-20`, `${a + 1}-01-20`].find((p) => p >= dia)!
  if ((Date.parse(plazo) - Date.parse(dia)) / 86_400_000 > 45) return null
  return `El 115 del trimestre se presenta hasta el 20/${plazo.slice(5, 7)}/${plazo.slice(0, 4)}.`
}
