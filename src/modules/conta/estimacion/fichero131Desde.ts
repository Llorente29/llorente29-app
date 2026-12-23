// src/modules/conta/estimacion/fichero131Desde.ts
//
// M131d3 (19/12) · De lo que calcula la pantalla (armar131) al fichero oficial del 131. Función pura: si lo que sale en la página 01 no suma
// la casilla 02 (días de alta o baja, otros repartos que el fichero no explica), no genera el fichero y dice por qué; nada se adivina.
import type { Casillas131, Trimestre131 } from './modulos'
import { tipo131, type ActividadDpa, type DatosFichero131 } from './modelo131Fichero'
import type { Resultado131 } from './modelo131Pantalla'

export interface EntradaFichero131 {
  ejercicio: number
  trimestre: Trimestre131
  nif: string
  nombre: string
  calculo: Resultado131
  rendimientoAnterior: number | null
  forma: 'domiciliacion' | 'ingreso' | 'cuenta_corriente'
  iban: string | null
  /** El tipo guardado al presentar, si lo hay. */
  tipoGuardado?: DatosFichero131['tipo'] | null
  version?: string
  nifDesarrollo?: string
}

export function datosFichero131(e: EntradaFichero131): { ok: true; datos: DatosFichero131 } | { ok: false; falta: string } {
  const c: Casillas131 | null = e.calculo.casillas
  if (!c) return { ok: false, falta: 'El 131 no se puede calcular todavía (faltan datos): no hay fichero.' }
  const act = e.calculo.actividades
  const conDatos = act.filter((a) => a.rendimiento?.ok && a.porcentaje !== null)
  if (conDatos.length > 5) return { ok: false, falta: 'El fichero del 131 admite 5 actividades; hay más.' }
  if (!e.nif.trim()) return { ok: false, falta: 'Falta el NIF de la empresa: sin él no hay fichero.' }
  for (const a of conDatos) {
    const ep = (a.actividad.epigrafe ?? '').replace(/[^0-9]/g, '')
    if (ep.startsWith('6594') || ep.startsWith('6919')) return { ok: false, falta: `El epígrafe ${a.actividad.epigrafe} exige la marca auxiliar de la Nota 2 del diseño (1 o 2), que Sumied no guarda todavía: no se genera.` }
    // Solo el 722: los demás llevan en su página el local, las mesas o el municipio, que el fichero todavía dejaría a cero.
    if (ep !== '722') return { ok: false, falta: `El fichero oficial todavía solo sale para el epígrafe 722: el ${a.actividad.epigrafe} lleva en su página datos (local, mesas, municipio) que Sumied no traslada. Copia las casillas en la Sede.` }
    const r = a.rendimiento as { ok: true; indices: unknown[] }
    if (r.indices.length > 0) return { ok: false, falta: `«${a.actividad.descripcion}» lleva índices correctores que el fichero aún no traslada a su casilla (B1): no se genera para no declarar un detalle distinto de la página 01.` }
  }
  const filas = conDatos.map((a) => {
    const r = a.rendimiento as Extract<NonNullable<typeof a.rendimiento>, { ok: true }>
    const pct = a.porcentaje as number
    return { epigrafe: (a.actividad.epigrafe ?? '').replace(/[^0-9A-Za-z]/g, '').slice(0, 4), rendimiento: r.neto, porcentaje: Math.round(pct * 100), resultado: Math.round((r.neto * pct) / 100) }
  })
  const suma = filas.reduce((s, f) => s + f.resultado, 0)
  const sumaRend = filas.reduce((x, f) => x + f.rendimiento, 0)
  if (sumaRend !== c['01']) return { ok: false, falta: `Los rendimientos de las actividades suman ${sumaRend / 100} € y la casilla 01 trae ${c['01'] / 100} €: no se genera.` }
  if (suma !== c['02']) return { ok: false, falta: `Las actividades suman ${suma / 100} € en la casilla 02 y el 131 calculado trae ${c['02'] / 100} €: hay un reparto (días, temporada…) que el fichero no explica todavía. No se genera.` }
  const detalle: ActividadDpa[] = conDatos.map((a) => {
    const r = a.rendimiento as Extract<NonNullable<typeof a.rendimiento>, { ok: true }>
    return {
      epigrafe: (a.actividad.epigrafe ?? '').replace(/[^0-9A-Za-z]/g, '').slice(0, 4),
      vehiculos: a.fila?.vehiculos ?? 0,
      // Solo si el elegido supera al que marca la norma (porcentajePago131 ya lo decide): si no, no se declaró «superior».
      porcentajeSuperior: a.fila?.porcentajePago && a.fila.porcentajePago > (a.porcentaje as number) ? Math.round(a.fila.porcentajePago * 100) : 0,
      incentivoEmpleo: r.empleo.importe, incentivoInversion: r.amortizacion,
      modulos: r.lineas.slice(0, 7).map((l) => ({ unidades: Math.round(l.unidades * 100), rendimiento: l.cuantia })),
    }
  })
  const tipo = e.tipoGuardado ?? tipo131(c['15'], e.trimestre, e.forma)
  if (tipo !== tipo131(c['15'], e.trimestre, tipo === 'U' || tipo === 'G' ? (tipo === 'U' ? 'domiciliacion' : 'cuenta_corriente') : 'ingreso'))
    return { ok: false, falta: `El tipo de autoliquidación ${tipo} no casa con la casilla 15 (${c['15'] / 100} €): no se genera.` }
  if (tipo === 'U' && !/^ES\d{22}$/.test((e.iban ?? '').replace(/\s/g, '').toUpperCase())) return { ok: false, falta: 'Domiciliación sin IBAN español válido: no se genera.' }
  // Tramo de la deducción 110.3 c: el mismo que la casilla 09 (100/75/50/25 €).
  const tramo = ({ 10000: 1, 7500: 2, 5000: 3, 2500: 4 } as Record<number, 1 | 2 | 3 | 4>)[c['09']] ?? 0
  return {
    ok: true,
    datos: {
      ejercicio: e.ejercicio, trimestre: e.trimestre, nif: e.nif, nombre: e.nombre,
      tipo,
      casillas: c, actividades: filas, detalle, ingresosSinDatosBase: c['03'],
      tramoDeduccion: tramo, iban: e.iban, version: e.version, nifDesarrollo: e.nifDesarrollo,
    },
  }
}
