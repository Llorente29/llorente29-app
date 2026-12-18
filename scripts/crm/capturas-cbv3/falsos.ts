// Capturas CBV3 · Lo que leería Recibos y cobros y lo que contestaría el envío, inventado (T11). Nada sale a nadie.
// Sin importar de src: tsconfig.node.json revisa scripts/**/*.ts sin los tipos de Vite.
type DatosRecibos = Record<string, unknown>
interface ResultadoAviso { enviado: boolean; texto: string }
const CUOTAS = [
  { gc_id: 'PM1', recibo_id: '00000000-0000-4000-8000-0000000cb301', party_id: 'p2', cliente: 'Taller Prueba Hermanos, S.C.', codigo: null, mes: '2026-12',
    estado_gc: 'failed', fecha: '2026-12-09', devuelto_el: '2026-12-09', cent: 36300, motivo: 'Fondos insuficientes', concepto: null, pagado_por: null, pagado_el: null,
    correo: 'taller@ejemplo.test' },
]
export async function leerRecibos(_empresa: string, mes: string): Promise<DatosRecibos> {
  return {
    recibos: { mes, recibos: [], sin_ficha: [], gocardless_leido_at: null, bancos: [], banco_cruzado_at: null, cobros_banco: [] },
    impagados: { hoy: '2027-01-08', empresa: 'Gestoría Ejemplo', cuotas: CUOTAS, cobros_sin_cuota: [], ajustes: { cada_dias: 3, avisos: 3, reclamar_solo: true, recargo_cent: 350, suspension_dia: null },
      tpv: false, iban: null, avisos: [], paradas: [], recibos_cerrados: [], paradas_detalle: [], sin_ficha: null },
    sinFichaAntes: [], ms: 1, despacho: 'Gestoría Ejemplo', textos: {}, plantilla: null, colorEmpresa: null, suspendidos: [], correosOtros: new Map(),
  }
}
export async function enviarAviso(): Promise<ResultadoAviso> {
  return { enviado: true, texto: 'Enviado el aviso 2 de 3 a taller@ejemplo.test por el Gmail de la empresa.' }
}
