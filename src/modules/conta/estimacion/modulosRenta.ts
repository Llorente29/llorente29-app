// src/modules/conta/estimacion/modulosRenta.ts
//
// REN11 (24/12) · De los datos-base del modelo 131 a lo que la Renta pide de cada actividad en módulos. Función pura.
// El 131 mira los datos a 1 de enero; la Renta, los del año: valen los definitivos («anual») y, si no están, los de enero, y se dice.
// Como en el 131, nada se adivina: lo que falta se dice y esa renta no se calcula.
import { tablaRenta } from '@/modules/conta/renta/motor/modulos2026'
import { EPIGRAFE_PRENSA, esDelCampo, type Quiosco } from '@/modules/conta/renta/prerenta/campo'
import type { Bien } from './bienes'
import { amortizacionOrden, type DatosModulos } from './modulos'
import { pequenaDimensionDe, type ActividadModulos, type FilaModulos, type Presentado131 } from './modelo131Pantalla'
import type { PagosDelAnio } from './librosRenta'

export interface ModulosDelAnio { actividades: DatosModulos[]; faltas: string[]; notas: string[] }

export function modulosDelAnio(e: { ejercicio: number; actividades: readonly ActividadModulos[]; filas: readonly FilaModulos[]; bienes: readonly Bien[]; /** Dónde está el quiosco de prensa; sin decirlo, un 659.4 es una librería. */ quiosco?: Quiosco | null; /** Lo del campo está apuntado en la renta: sus actividades no se buscan en el 131. */ campoApuntado?: boolean }): ModulosDelAnio {
  const ini = `${e.ejercicio}-01-01`, fin = `${e.ejercicio}-12-31`
  const activas = e.actividades.filter((a) => (!a.inicio || a.inicio <= fin) && (!a.fin || a.fin >= ini))
  const r: ModulosDelAnio = { actividades: [], faltas: [], notas: [] }
  if (!activas.length) r.faltas.push(`No hay ninguna actividad en ${e.ejercicio}.`)
  for (const a of activas) {
    const nombre = `«${a.descripcion || a.epigrafe || 'actividad'}»`
    const de = (anio: number, momento: FilaModulos['momento']) => e.filas.find((f) => f.actividadId === a.id && f.ejercicio === anio && f.momento === momento) ?? null
    const anual = de(e.ejercicio, 'anual'), fila = anual ?? de(e.ejercicio, 'inicio')
    const partido = (!!a.inicio && a.inicio > ini) || (!!a.fin && a.fin < fin)
    const quiosco = a.epigrafe === EPIGRAFE_PRENSA ? e.quiosco ?? null : null, epigrafe = quiosco ? `${EPIGRAFE_PRENSA}-quiosco` : a.epigrafe
    const tabla = epigrafe ? tablaRenta(e.ejercicio, epigrafe) : null
    const falta = (texto: string) => { r.faltas.push(`${nombre}: ${texto}`) }
    if (a.profesional) { falta('es profesional, y en módulos solo van las empresariales.'); continue }
    if (e.campoApuntado && esDelCampo(a.epigrafe)) continue
    if (!a.epigrafe || !epigrafe) { falta('no tiene epígrafe. Si es del campo, apunta sus productos en «Quiosco o campo»; si no, ponlo en su ficha.'); continue }
    if (!tabla && esDelCampo(a.epigrafe)) { falta('es del campo: apunta sus productos en «Quiosco o campo».'); continue }
    if (!tabla) { falta(`el epígrafe ${a.epigrafe} no está en los módulos de ${e.ejercicio}.`); continue }
    if (!fila || fila.sinDatosBase) { falta(`faltan sus datos-base de ${e.ejercicio} en el modelo 131.`); continue }
    if (partido && !anual) { falta(`empezó o acabó en ${e.ejercicio}: hacen falta sus datos-base definitivos del año, no los del 131.`); continue }
    const sinUnidad = tabla.modulos.filter((m) => m.clave !== 'asalariado' && fila.unidades[m.clave] === undefined)
    if (sinUnidad.length) { falta(`falta en sus datos-base ${sinUnidad.map((m) => `«${m.texto}»`).join(', ')} (pon 0 si no hay).`); continue }
    const especial = tabla.indicesEspeciales
    if ((especial === 'autotaxis') && !fila.poblacion) { falta('pon la población del municipio.'); continue }
    if (especial === 'transporte_mercancias' && fila.vehiculos === 0 && !fila.indiceTransporte) { falta('pon cuántos vehículos hay.'); continue }
    const pequena = pequenaDimensionDe(fila, tabla)
    if ('falta' in pequena) { falta(`${pequena.falta}.`); continue }
    const anterior = de(e.ejercicio - 1, 'anual') ?? de(e.ejercicio - 1, 'inicio')
    if (a.epigrafe === EPIGRAFE_PRENSA && !quiosco) r.notas.push(`${nombre}: se calcula como librería. Si es un quiosco en la calle, dilo en «Quiosco o campo».`)
    if (!anual) r.notas.push(`${nombre}: con los datos-base del 131, los de 1 de enero. Los definitivos del año pueden cambiar el resultado.`)
    r.actividades.push({
      ejercicio: e.ejercicio, epigrafe, quiosco, unidades: { ...fila.unidades, asalariado: fila.asalariados }, asalariadosAnterior: anterior ? anterior.asalariados : null,
      amortizacion: amortizacionOrden(e.bienes.filter((b) => b.actividadId === a.id || (b.actividadId === null && activas.length === 1)), e.ejercicio, false),
      transporte: especial === 'transporte_mercancias' ? (fila.indiceTransporte ?? (fila.vehiculos === 1 ? 'un_vehiculo' : null)) : null,
      poblacion: fila.poblacion, pequena: pequena.valor, temporadaDias: fila.temporadaDias, inicio: fila.inicioNueva && a.inicio ? { fecha: a.inicio, discapacidad: fila.inicioDiscapacidad } : null,
      gastosExtraordinarios: fila.gastosExtraordinarios, otrasPercepciones: 0,
    })
  }
  return r
}

/** Lo ya pagado: las retenciones de sus facturas y los 131 presentados que salieron a ingresar (casilla 15). */
export function pagosDel131(retenciones: number, presentados: readonly Presentado131[]): PagosDelAnio {
  const si = ([1, 2, 3, 4] as const).filter((t) => presentados.some((p) => p.trimestre === t))
  return {
    modelo: '131', retenciones: Math.max(0, retenciones), pagado: presentados.reduce((s, p) => s + Math.max(0, p.casillas['15']), 0), presentados: si,
    sinPresentar: ([1, 2, 3, 4] as const).filter((t) => !si.includes(t)), previsto4T: null, estimados: [], estimado: 0, casiTodoRetenido: false,
  }
}
