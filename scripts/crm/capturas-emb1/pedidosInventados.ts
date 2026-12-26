// RECL1 · Los documentos pedidos de mentira: la base en memoria, con lo justo para la pantalla. Todo inventado (T11). Nada sale de aquí.
type Fila = Record<string, unknown>
const q = new URLSearchParams(window.location.search)
const dia = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString() }
const falta = (clave: string, nombre: string, suelto = true): Fila => ({ clave, nombre, suelto })
const pet = (id: string, nombre: string, estado: string, dias: number, pedidos: number, faltan: Fila[], x: Fila = {}): Fila => ({
  id, party_id: `pp-${id}`, nombre, para: `${id}@ejemplo.invalid`, creada_at: dia(-dias), van: 0, veces: 3, ultimo_at: null, estado, contesto_at: null, conversacion_id: null, toca_at: null, pedidos, faltan, ...x })
const d = {
  encendido: q.has('encendido'), cambiado_at: null as string | null, a_los_dias: 5, cada_dias: 7, veces: 3, puedo_encender: !q.has('sinpermiso'), hay_correo: !q.has('sincorreo'),
  texto: { asunto: 'Nos faltan 2 documentos', texto: 'Hola, Nombre:\n\nPara seguir con lo tuyo nos faltan:\n· Contrato de alquiler\n· Extracto del banco de noviembre\n\nPuedes subirlos aquí, con una foto o en PDF:\nhttps://…' },
  peticiones: q.has('vacia') ? [] : [
    pet('taller', 'Talleres Supuestos SL', 'esperando', 6, 3, [falta('t1', 'Contrato de alquiler del local'), falta('t2', 'Extracto del banco de noviembre')], { toca_at: dia(-1) }),
    pet('bar', 'Bar de Mentira SL', 'esperando', 14, 1, [falta('b1', 'DNI del administrador', false)], { van: 1, ultimo_at: dia(-7), toca_at: dia(3) }),
    pet('clinica', 'Clínica Ficticia SLP', 'contestado', 9, 2, [falta('c1', 'Escritura de constitución', false), falta('c2', 'Certificado de estar al corriente con la Seguridad Social')], { van: 1, contesto_at: dia(-1), conversacion_id: 'conv' }),
    pet('optica', 'Óptica Inventada SL', 'agotado', 30, 1, [falta('o1', 'Facturas de compra del tercer trimestre')], { van: 3 }),
    pet('estudio', 'Estudio Hipotético SL', 'fallido', 12, 2, [falta('e1', 'Póliza del seguro')], { van: 1 }),
  ],
  hechos: q.has('vacia') ? [] : [
    { id: 'h1', party_id: 'pp-bar', nombre: 'Bar de Mentira SL', numero: 1, para: 'bar@ejemplo.invalid', at: dia(-7), estado: 'enviado', fallo: null },
    { id: 'h2', party_id: 'pp-estudio', nombre: 'Estudio Hipotético SL', numero: 1, para: 'estudio@ejemplo.invalid', at: dia(-5), estado: 'fallido', fallo: 'no existe' },
  ],
}
/** Para la ficha: lo que el despacho pide siempre a sus clientes y cómo está. */
const requerido = (id: string, nombre: string, estado: string): Fila => ({ id, nombre, tipo_cliente: null, caduca_meses: null, estado, archivo_id: null, caduca_el: null, pedido_at: null })
const una = (id: unknown) => d.peticiones.find((x) => x.id === id)!
const quitar = (id: unknown) => { d.peticiones.splice(d.peticiones.indexOf(una(id)), 1) }
const toca = (aLos: number) => d.peticiones.filter((x) => x.estado === 'esperando' && Date.parse(x.creada_at as string) < Date.parse(dia(-aLos)) + 1000 && (!x.toca_at || Date.parse(x.toca_at as string) < Date.now())).length
export const RPC_PEDIDOS: Record<string, (a: Fila) => unknown> = {
  conta_crm_documentos_cliente: () => ({ tipo_cliente: 'sociedad', requeridos: [requerido('r1', 'DNI del administrador', 'falta'), requerido('r2', 'Escritura de constitución', 'falta')], archivos: [], peticiones: [], para: 'taller@ejemplo.invalid', registro_id: null, puede_ajustar: true }),
  conta_crm_papeles_pedir: (a) => { (window as unknown as { pedido: Fila }).pedido = a; return { id: 'x', para: 'taller@ejemplo.invalid', pedidos: 3, texto: 'Enviado a taller@ejemplo.invalid: 3 documentos.' } },
  conta_crm_papeles_pendientes: () => structuredClone(d),
  conta_crm_papeles_como: () => structuredClone(d),
  conta_crm_papeles_cuantos: ({ p_a_los }) => toca(p_a_los as number),
  conta_crm_papeles_poner: (a) => {
    if (q.has('cambia') && a.p_encendido) throw new Error('Mientras lo mirabas ha cambiado a cuántos les toca. Míralo otra vez.')
    Object.assign(d, { encendido: a.p_encendido, a_los_dias: a.p_a_los, cada_dias: a.p_cada, veces: a.p_veces, cambiado_at: dia(0) }); return null
  },
  conta_crm_papeles_reclamar: ({ p_peticion, p_si }) => { Object.assign(una(p_peticion), { estado: p_si ? 'esperando' : 'parado', toca_at: p_si ? dia(5) : null, van: 0 }); return null },
  conta_crm_papeles_recibido: ({ p_suelto }) => {
    const x = d.peticiones.find((y) => (y.faltan as Fila[]).some((f) => f.clave === p_suelto))!
    x.faltan = (x.faltan as Fila[]).filter((f) => f.clave !== p_suelto)
    if ((x.faltan as Fila[]).length) return false
    quitar(x.id); return true
  },
  conta_crm_papeles_dejar: ({ p_peticion }) => { quitar(p_peticion); return null },
}
