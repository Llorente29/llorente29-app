// La base inventada del alta: contesta y cambia como las funciones de 20261226T2100_3b4gtr_alta_del_cliente_ganado.sql, sin red.
import type { Alta } from '@/modules/conta/crm/clientes/ficha/alta/modelo'

const caso = new URLSearchParams(location.search).get('caso') ?? 'enviado'
const AT = '2026-12-26T10:00:00Z', DESPUES = '2026-12-26T17:00:00Z', quien = 'Ana Prueba'
const persona = { nombre: 'Luis Ejemplo Inventado', nif: '00000000T', nacimiento: '1984-05-12', lugar: 'Villa Inventada', nacionalidad: 'España', caduca: '2032-04-30', cargo: 'Administrador único' }
const papel = (id: string, que: 'dni_delante' | 'dni_detras' | 'escrituras', nombre: string) => ({ id, que, nombre, tipo: 'application/pdf', bytes: 1000, ruta: `inventada/${id}`, subido_at: DESPUES })
const a: Alta = {
  id: 'a1', estado: 'enviado', puedo: true, cliente_nuevo: true, empresa: 'Asesoría Inventada', presupuesto: { referencia: 'P-7K2M9Q', concepto: 'Asesoría de sociedad y nóminas', importe_cent: 22990, pagado_cent: 22990, metodo: 'tarjeta', aceptado_at: AT },
  pagado_at: AT, enviado_at: DESPUES, abierto_at: AT, caduca_at: '2099-01-01T10:00:00Z', decidido_at: null, decidido_por: null, se_le_pide: null, vale_la_de: false, revisar_el: null, cuota_at: null, cuota_fallo: null,
  cuota: [{ nombre: 'Asesoría de sociedad', periodo: 'mes', importe: 190, con_iva: false, desde: '2027-01-01', modo: 'cuota', porque: null }, { nombre: 'Nóminas', periodo: 'mes', importe: 15, con_iva: false, desde: '2027-01-01', modo: 'a_mano', porque: 'Se cobra por trabajador.' }],
  tareas: { id: 't', titulo: 'Alta de cliente nuevo', total: 9, hechas: 1 }, token: 'a'.repeat(32), correo: null,
  datos: { tipo: 'empresa', nombre: 'Panadería Inventada, S.L.', nif: 'B00000000', representante: persona, domicilio: 'Calle Inventada, 1, Villa Inventada', telefono: '', actividad: 'Una panadería con obrador y tres empleados.', titulares: [{ nombre: persona.nombre, nif: persona.nif, porcentaje: 62.5, nacimiento: persona.nacimiento, nacionalidad: 'España', residencia: 'España' }], sin_titulares: false, administradores: '', cuenta_propia: true, por_cuenta_de: '', cargo_publico: false, cargo_publico_cual: '', iban_final: '0000' },
  comprobaciones: {}, riesgo: null, riesgo_porque: null, papeles: [papel('p1', 'dni_delante', 'dni-delante.jpg'), papel('p2', 'dni_detras', 'dni-detras.jpg'), papel('p3', 'escrituras', 'escrituras-de-constitucion.pdf')],
  historia: [{ at: AT, que: 'Aceptó el presupuesto.', quien: null }, { at: AT, que: 'Pagó 229,90 €.', quien: null }, { at: DESPUES, que: 'Mandó su identificación.', quien: null }],
}
if (caso === 'esperando') Object.assign(a, { estado: 'esperando', enviado_at: null, abierto_at: null, datos: null, papeles: [], historia: a.historia!.slice(0, 2) })
if (caso === 'caducado') Object.assign(a, { estado: 'esperando', enviado_at: null, datos: null, papeles: [], caduca_at: '2026-01-01T10:00:00Z' })
if (caso === 'nif') a.datos!.nif_de_otro = true
if (caso === 'sinpermiso') { a.puedo = false; for (const k of ['datos', 'papeles', 'token', 'historia', 'comprobaciones'] as const) delete a[k] }
let apagada = caso === 'apagada'
const FUNCIONES: Record<string, (x: Record<string, unknown>) => unknown> = {
  conta_alta_de_cliente: () => [structuredClone(a)], conta_alta_papel_visto: () => null,
  conta_alta_comprobar: (x) => { a.comprobaciones = { ...a.comprobaciones, [x.p_cual as string]: { resultado: x.p_resultado as string, at: DESPUES, quien } } },
  conta_alta_enlace_nuevo: () => { a.token = 'b'.repeat(32); a.caduca_at = '2099-01-01T10:00:00Z'; return a.token },
  conta_alta_decidir: (x) => {
    const d = x.p_datos as Record<string, string>
    if (x.p_que === 'pedir') { Object.assign(a, { estado: 'esperando', se_le_pide: d.que }); return { frase: 'Guardado. Copia el mensaje y mándaselo.' } }
    Object.assign(a, { decidido_at: DESPUES, decidido_por: quien, riesgo_porque: d.porque })
    if (x.p_que === 'no_seguir') { a.estado = 'rechazado'; return { frase: 'Guardado. No se le cobra ninguna cuota.' } }
    Object.assign(a, { estado: 'identificado', riesgo: d.riesgo, revisar_el: d.revisar_el, ...(apagada ? { cuota_fallo: 'Los cambios de tarifa están apagados en Asesoría Inventada.' } : { cuota_at: DESPUES }) })
    return { frase: apagada ? 'Identificado. La cuota espera.' : 'Identificado. Su cuota empieza en enero de 2027.' }
  },
  conta_alta_cuota: (x) => {
    if (x.p_a_mano) { Object.assign(a, { cuota_at: DESPUES, cuota_fallo: null, cuota: a.cuota.map((l) => (l.modo === 'a_mano' ? { ...l, modo: 'puesta', porque: null } : l)) }); return { frase: 'Apuntado: la cuota ya está puesta.' } }
    apagada = false; Object.assign(a, { cuota_at: DESPUES, cuota_fallo: null }); return { frase: 'Cuota puesta. Empieza en enero de 2027.' } },
}
export const isSupabaseEnabled = true
export const supabase = {
  rpc: async (n: string, x: Record<string, unknown>) => { ((window as unknown as { pedidas: unknown[] }).pedidas ??= []).push([n, x]); return FUNCIONES[n] ? { data: FUNCIONES[n](x) ?? null, error: null } : { data: null, error: { message: `No existe ${n}` } } },
  storage: { from: () => ({ createSignedUrl: async (r: string) => ({ data: { signedUrl: `/inventado.html#${r}` }, error: null }) }) },
}
