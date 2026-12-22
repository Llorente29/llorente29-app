// supabase/functions/_shared/estimacion/modulosIva.ts
//
// M303S (23/12) · LAS TABLAS DEL I.V.A. SIMPLIFICADO DE LA ORDEN DE MÓDULOS, como datos, por año y epígrafe. Van aparte de las
// del I.R.P.F. (modulosTablas.ts) porque hay epígrafes con una y sin la otra. El 303 lo calcula la base (_conta_modulos_iva, en la
// 20261223T1400): son las mismas cifras y una unitaria las compara. Aquí sirven para saber qué unidades hay que teclear.
//
// Fuente 2026: Orden HAC/1425/2025 (BOE-A-2025-25272), Anexo II, régimen especial simplificado: cuota devengada anual por unidad,
// cuota mínima por operaciones corrientes y porcentaje de ingreso a cuenta. «Empleado» = asalariado + no asalariado.
// Sin cargar, y se dice: 722 de residuos, comisiones por loterías (673.2, por ejemplo) y el resto de epígrafes. Importes en céntimos.

export type ClaveModuloIva = 'empleado' | 'carga' | 'superficie' | 'distancia' | 'potencia' | 'mesas' | 'barra' | 'maquinas_a' | 'maquinas_b'
export interface ModuloIva { clave: ClaveModuloIva; texto: string; unidad: string; importe: number }
export interface TablaIva { modulos: readonly ModuloIva[]; cuotaMinimaPct: number; ingresoCuentaPct: number; indicador: string | null }

const empleado = (importe: number): ModuloIva => ({ clave: 'empleado', texto: 'Personal empleado', unidad: 'persona', importe })
const carga = (importe: number): ModuloIva => ({ clave: 'carga', texto: 'Carga de vehículos', unidad: 'toneladas', importe })
const superficie = (importe: number): ModuloIva => ({ clave: 'superficie', texto: 'Superficie del local', unidad: 'm²', importe })

export const TABLAS_IVA: Readonly<Record<number, Readonly<Record<string, TablaIva>>>> = {
  2026: {
    '722': { modulos: [empleado(414999), carga(38855)], cuotaMinimaPct: 10, ingresoCuentaPct: 5, indicador: '1' },
    '8495': { modulos: [empleado(414999), carga(38855)], cuotaMinimaPct: 10, ingresoCuentaPct: 5, indicador: null },
    '699': { modulos: [empleado(767169), superficie(4631)], cuotaMinimaPct: 32, ingresoCuentaPct: 10, indicador: null },
    '6912': { modulos: [empleado(855627), superficie(1654)], cuotaMinimaPct: 30, ingresoCuentaPct: 9, indicador: null },
    '7212': { modulos: [empleado(90346), { clave: 'distancia', texto: 'Distancia recorrida', unidad: 'miles de km', importe: 878 }], cuotaMinimaPct: 10, ingresoCuentaPct: 5, indicador: null },
    '6732': {
      modulos: [
        empleado(257752),
        { clave: 'potencia', texto: 'Potencia eléctrica', unidad: 'kW contratados', importe: 4783 },
        { clave: 'mesas', texto: 'Mesas', unidad: 'de cuatro personas', importe: 5669 },
        { clave: 'barra', texto: 'Longitud de barra', unidad: 'metros', importe: 6289 },
        { clave: 'maquinas_a', texto: 'Máquinas tipo A', unidad: 'máquinas', importe: 17715 },
        { clave: 'maquinas_b', texto: 'Máquinas tipo B', unidad: 'máquinas', importe: 65545 },
      ],
      cuotaMinimaPct: 6, ingresoCuentaPct: 2, indicador: null,
    },
  },
}

/** «722A» y «849.5» → «722» y «8495»: la Orden no distingue la letra de ERP10. */
const cifras = (epigrafe: string) => epigrafe.replace(/[^0-9]/g, '')

export function tablaIvaDe(ejercicio: number, epigrafe: string): TablaIva | null {
  if (/^\s*722\W*[B-Z]\s*$/i.test(epigrafe)) return null // otra letra del 722: residuos, con otra tabla
  return TABLAS_IVA[ejercicio]?.[cifras(epigrafe)] ?? null
}

/** Las unidades que hay que teclear además del personal asalariado: las del I.R.P.F. y las del I.V.A., cada una una vez. */
export function unidadesQueTeclear(irpf: readonly { clave: string; texto: string; unidad: string }[] | null, iva: TablaIva | null): { clave: string; texto: string; unidad: string }[] {
  const salida = (irpf ?? []).filter((m) => m.clave !== 'asalariado').map((m) => ({ clave: m.clave, texto: m.texto, unidad: `${m.unidad}s` }))
  if (iva && !salida.some((m) => m.clave === 'no_asalariado')) salida.push({ clave: 'no_asalariado', texto: 'Personal no asalariado', unidad: 'personas' })
  for (const m of iva?.modulos ?? []) if (m.clave !== 'empleado' && !salida.some((x) => x.clave === m.clave)) salida.push({ clave: m.clave, texto: m.texto, unidad: m.unidad })
  return salida
}
