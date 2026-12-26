// Una base de mentira, en memoria, con lo justo para la pantalla de Embudos. Todo inventado (T11).
import { RPC_TRABAJO } from './trabajoInventado'
import { totalDe, type LineaPresupuesto } from '@/modules/conta/crm/embudos/clientes/lineas'
import { PASOS } from '@/modules/conta/crm/constituciones/modelo'
import { conMeta, RPC_WA } from './whatsappInventado'
import { RPC_PEDIDOS } from './pedidosInventados'
import { CLIENTES, CONTACTOS, MENSAJES, RPC_BANDEJA } from './bandejaInventada'
type Fila = Record<string, unknown>
/** Escrita aquí y no importada: documento.ts acaba importando esta base, y la página se quedaría en blanco. */
const ENCARGO = `# Hoja de encargo
Servicios contratados

{nombre} (el cliente) encarga a {empresa} los servicios de esta hoja, con estas condiciones.

## 1. Trabajos que se van a realizar

{trabajos}

## 2. Qué no incluye

- La presentación de declaraciones complementarias o rectificativas, que se presupuestaría aparte.
- Los impuestos, recargos, intereses o sanciones, la defensa ante una inspección y la auditoría de cuentas.

Cualquier trabajo que no esté en el punto 1 necesita un acuerdo previo por escrito.

## 3. Qué aporta el cliente

- Extractos de todos los bancos.
- Facturas de ventas, de compras y de gastos, y los tickets pagados en efectivo.
- Los contratos y documentos que hagan falta para los trabajos del punto 1.

## 4. Plazo

{empresa} hará los trabajos dentro de los plazos de cada impuesto. Para cumplirlos, el cliente entregará la documentación del punto 3 a tiempo. Lo que llegue más tarde alarga el plazo los mismos días.

## 5. Precio y forma de pago

{presupuesto}

**Forma de pago:** la que figura en el presupuesto aceptado por el cliente.

## 6. Responsabilidad de cada parte

El cliente responde de que la documentación y los datos que entrega son completos y ciertos. {empresa} responde de hacer el trabajo con diligencia y según la normativa. Lo que no tenga justificante no se registrará como gasto deducible.

## 7. Confidencialidad y datos personales

{empresa} guardará secreto sobre la información que reciba. Tratará los datos personales solo para este encargo y siguiendo las instrucciones del cliente, como encargado del tratamiento. Si las partes no tienen ya firmado el contrato que exige el artículo 28 del Reglamento (UE) 2016/679, lo firmarán junto con este documento.

**Las dos partes aceptan estas condiciones y firman a {hoy}.**

{firmas}`
const dia = (n: number, h?: number) => { const d = new Date(); d.setDate(d.getDate() + n); if (h != null) d.setHours(h, 0, 0, 0); return d.toISOString() }
const PERSONAS = [['u1', 'Eva Inventada'], ['u2', 'Ana Ejemplo'], ['u3', 'Luis Ficticio'], ['u4', 'Marta Supuesta']].map(([user_id, nombre]) => ({ user_id, nombre, correo: `${user_id}@ejemplo.invalid` }))
/** ?mover=1: cambiar de paso tarda. ?lento=1: el ajuste de Cobros tarda. ?vacia=1: sin tablero de constituciones ni notas. ?falla=<id>: esa tarjeta no se deja cambiar. */
const p = new URLSearchParams(location.search)
const vacia = p.has('vacia'), falla = p.get('falla')
const c = (id: string, nombre: string, paso: string, dias: number, responsable_id: string | null, marcados: number, x: Fila = {}): Fila => ({
  id, account_id: 'c', embudo_id: 'circe', titulo: `Constitución de ${nombre}`, paso_id: `c-${paso}`, paso_desde: dia(-dias), creado_at: dia(-dias - 12), actualizado_at: dia(0), responsable_id, party_id: null,
  telefono: null, correo: null, archivado_at: null, importe: null, externo_crm: null,
  datos: { estatutos: 'tipo', capital: 3000, contacto: 'Persona Inventada', hechos: PASOS.find((s) => s.clave === paso)!.puntos.slice(0, marcados).map((q) => q.clave) }, ...x })
/** Un logo y una firma inventados, dibujados aquí. */
const lienzo = (w: number, h: number, pinta: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; pinta(c.getContext('2d')!); return c }
const garabato = () => lienzo(400, 160, (g) => { g.strokeStyle = '#1b2b6b'; g.lineWidth = 5; g.beginPath(); g.moveTo(20, 110); g.bezierCurveTo(90, -40, 110, 220, 170, 70); g.bezierCurveTo(210, 0, 220, 170, 280, 80); g.lineTo(385, 60); g.stroke() }).toDataURL('image/png')
const logotipo = () => new Promise<Blob | null>((ok) => lienzo(300, 300, (g) => { g.fillStyle = '#00818b'; g.beginPath(); g.arc(150, 150, 150, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 90px sans-serif'; g.textAlign = 'center'; g.fillText('INV', 150, 180) }).toBlob(ok, 'image/png'))
let nNota = 0
const n = (id: string, cliente: string, paso: string, dias: number, importe: number, mes = '2026-12', motivo: string | null = null): Fila => {
  const numero = `NC-2026-${String(100 + ++nNota)}`
  return { id, account_id: 'c', embudo_id: 'cob', titulo: `${numero} · ${cliente}`, paso_id: `k-${paso}`, paso_desde: dia(-dias), creado_at: dia(-dias), actualizado_at: dia(0), responsable_id: 'u4', party_id: `p-${id}`,
    archivado_at: null, importe, externo_crm: 'sumied_cobros', datos: { recibo_id: id, company_id: 'e1', numero, mes, cargo_el: `${mes}-28`, motivo } }
}
// Clientes nuevos (EMB2): el embudo «Ventas» de Sumied y uno copiado de Bitrix24.
const PASOS_VENTA: [string, string, string, number | null, string | null][] = [['nuevos', 'Nuevos', '#64748B', 1, null], ['en_conversacion', 'En conversación', '#1E63C9', 7, null], ['propuesta_enviada', 'Propuesta enviada', '#D97706', 5, null], ['pagado', 'Pagado', '#15803D', null, 'ganado'], ['descartado', 'Descartado', '#B91C1C', null, 'perdido']]
const PASOS_BX: [string, string, string | null][] = [['a', 'Primer contacto', null], ['b', 'Indecisos', null], ['c', 'Propuesta enviada', null], ['d', 'Convertido', 'ganado']]
let nTel = 0
const v = (id: string, titulo: string, paso: string, dias: number, importe: number | null, responsable_id: string | null, servicio: string | null, canal: string | null, x: Fila = {}): Fila => ({
  id, account_id: 'c', objeto_id: 'o3', embudo_id: 'ven', titulo, paso_id: `v-${paso}`, paso_desde: dia(-dias), creado_at: dia(-dias - 3), actualizado_at: dia(0), responsable_id, party_id: null, telefono: `+34600000${String(100 + ++nTel)}`,
  correo: `hola@${id}.ejemplo.invalid`, nif: null, importe, origen: 'pantalla', archivado_at: null, externo_crm: null, externo_url: null, datos: { servicio, canal }, ...x })
const bx = (id: string, titulo: string, paso: string, dias: number, importe: number | null, x: Fila = {}): Fila => v(id, titulo, paso, dias, importe, 'u2', null, null, { objeto_id: 'o4', embudo_id: 'bxe', paso_id: `b-${paso}`, origen: 'bitrix24', externo_crm: 'bitrix24', externo_url: 'https://ejemplo.invalid/crm/lead/1/', datos: {}, ...x })
const lista = (clave: string, nombre: string, opciones: [string, string, number?][]) => ({ id: `at-${clave}`, account_id: 'c', objeto_id: 'o3', clave, nombre, tipo: 'lista', archivado_at: null, opciones: { opciones: opciones.map(([k, n, precio]) => ({ clave: k, nombre: n, precio })) } })
// EMB3 · Un embudo creado en el despacho, con datos obligatorios y automatizaciones.
const PASOS_RENTA: [string, string, string, number | null, string | null, Fila[]?][] = [['pedir', 'Pedir datos', '#64748b', 3, null, [{ campo: 'contacto', modo: 'obligatorio' }]], ['borrador', 'Borrador hecho', '#2f5fe8', 5, null, [{ campo: 'nif', modo: 'obligatorio' }, { campo: 'importe', modo: 'avisar' }]],
  ['visto', 'Visto bueno del cliente', '#a45a00', 4, null], ['presentada', 'Presentada', '#157f4e', null, 'ganado'], ['no', 'No la hace con nosotros', '#b3261e', null, 'perdido', [{ campo: 'datos.motivo_perdida', modo: 'obligatorio' }]]]
const re = (id: string, titulo: string, paso: string, dias: number, importe: number | null, quien: string | null, x: Fila = {}): Fila => v(id, titulo, paso, dias, importe, quien, 'renta', 'whatsapp', { embudo_id: 'ren', paso_id: `n-${paso}`, ...x })
const tarea = (id: string, titulo: string, registro_id: string, vence_at: string | null, x: Fila = {}): Fila => ({ id, account_id: 'c', titulo, registro_id, vence_at, estado: 'pendiente', responsable_id: 'u1', creada_por: 'u1', padre_id: null, repetir: null, etiquetas: [], ...x })
const PASOS_COBRO: [string, string, number, number | null, string | null][] = [['por_cargar', 'Por cargar', 10, null, null], ['cargado', 'Cargado', 20, 10, null], ['cobrado', 'Cobrado', 30, null, 'ganado'], ['devuelto', 'Devuelto', 40, 3, null],
  ['vuelto_a_pasar', 'Vuelto a pasar', 50, 10, null], ['aviso_1', 'Aviso 1', 60, 7, null], ['aviso_2_3', 'Aviso 2 · 3', 70, 7, null], ['suspendido', 'Suspendido', 80, null, null], ['cerrado', 'Cerrado', 90, null, 'ganado'], ['anulado', 'Anulada', 100, null, 'perdido']]
const tablas: Record<string, Fila[]> = {
  conta_crm_objeto: vacia ? [] : [{ id: 'o1', account_id: 'c', clave: 'tramite' }, { id: 'o2', account_id: 'c', clave: 'cobro' }, { id: 'o3', account_id: 'c', clave: 'prospecto' }, { id: 'o4', account_id: 'c', clave: 'bx_lead', externo_crm: 'bitrix24', externo_id: 'lead' }],
  conta_crm_embudo: [{ id: 'circe', account_id: 'c', objeto_id: 'o1', clave: 'constitucion_circe', archivado_at: null }, { id: 'cob', account_id: 'c', objeto_id: 'o2', clave: 'cobros', archivado_at: null },
    { id: 'ven', account_id: 'c', objeto_id: 'o3', clave: 'ventas', nombre: 'Ventas', archivado_at: null }, { id: 'ren', account_id: 'c', objeto_id: 'o3', clave: 'rentas', nombre: 'Rentas', archivado_at: null }, { id: 'bxe', account_id: 'c', objeto_id: 'o4', clave: 'bx_1', nombre: 'Prospectos', archivado_at: null }],
  conta_crm_atributo: [lista('servicio', 'Servicio', [['alta_autonomo', 'Alta autónomo', 48.4], ['sociedad', 'Creación de sociedad', 1000], ['asesoria_online', 'Asesoría mensual', 60.5], ['renta', 'Renta', 78.65]]),
    lista('canal', 'Canal', [['whatsapp', 'WhatsApp'], ['web', 'Web'], ['llamada', 'Llamada'], ['recomendacion', 'Recomendación']]), lista('motivo_perdida', 'Motivo de pérdida', [['precio', 'Le parece caro'], ['otra', 'Ya tiene otra asesoría'], ['no_contesta', 'No contesta'], ['no_necesita', 'Ya no lo necesita']]), { ...lista('actividad', 'Actividad', []), tipo: 'texto', opciones: {} }],
  conta_crm_documento_plantilla: p.has('sinplantillas') ? [] : [{ id: 'dp1', account_id: 'c', nombre: 'Hoja de encargo', cuerpo: ENCARGO, cambiado_at: dia(-2), archivado_at: null }],
  company: [{ id: 'e1', account_id: 'c', is_active: true, legal_name: 'Asesoría Inventada SL', trade_name: 'Asesoría Inventada', tax_id: 'B00000000', fiscal_street_type: 'Calle', fiscal_street: 'de Mentira', fiscal_number: '1', fiscal_extra: null, fiscal_postal_code: '00000', fiscal_city: 'Ciudad Inventada', phone: '600 000 000', email: 'hola@ejemplo.invalid', logo_path: 'c/e1/logo.png', color: null }],
  // La que factura con el modelo de QBO sale con su verde. ?sinfirma=1: aún no ha puesto quién firma.
  conta_factura_sumied_emitida: [{ account_id: 'c', company_id: 'e1', prueba: false, invoice_id: 'f1' }],
  conta_crm_documento_firma: p.has('sinfirma') ? [] : [{ company_id: 'e1', account_id: 'c', nombre: 'Persona Inventada', documento: '(inventado)', cargo: 'Administradora', imagen: garabato() }],
  conta_crm_presupuesto: [{ id: 'pr1', registro_id: 'v4', company_id: 'e1', concepto: 'Asesoría y alta', importe_cent: 72600, estado: 'enviado', enviado_at: dia(-1, 10), lineas: [
    { nombre: 'Asesoría de sociedad', detalle: 'Impuestos, contabilidad y nóminas', cantidad: 1, precio_cent: 20000, con_iva: false, iva: 21, descuento: 0, periodo: 'mes' }, { nombre: 'Alta de trabajadores', detalle: null, cantidad: 8, precio_cent: 5000, con_iva: false, iva: 21, descuento: 0, periodo: 'vez' }] }],
  conta_crm_archivo: [{ id: 'f2', objeto: 'registro', objeto_id: 'v4', nombre: 'Hoja_de_encargo_2026.pdf', ruta: 'c/registro/v4/2-Hoja.pdf', tipo_mime: 'application/pdf', bytes: 93000, subido_por: 'u1', creado_at: dia(-3), borrado_at: null },
    { id: 'f1', objeto: 'registro', objeto_id: 'v6', nombre: 'Propuesta de servicios.pdf', ruta: 'c/registro/v6/1-Propuesta.pdf', tipo_mime: 'application/pdf', bytes: 184000, subido_por: 'u1', creado_at: dia(-2), borrado_at: null }],
  conta_crm_tarea_plantilla: [
    { id: 'pl1', account_id: 'c', creado_at: dia(-9), nombre: 'Alta de autónomo', titulo: 'Alta de autónomo', dias_vence: 2, pide_aprobacion: true, subtareas: [], archivado_at: null, listas: [{ nombre: 'Alta', puntos: ['Revisar el formulario', 'Llamar para confirmar los datos', 'Pedir el certificado electrónico', 'Autorizar en Sistema RED', 'Alta en Hacienda, modelo 037', 'Alta en la Seguridad Social', 'Crear la ficha y guardar los documentos', 'Mandar la bienvenida'] }] },
    { id: 'pl2', account_id: 'c', creado_at: dia(-9), nombre: 'Alta de empleado', titulo: 'Alta de empleado', dias_vence: null, pide_aprobacion: false, subtareas: [], archivado_at: null, listas: [{ nombre: 'Alta', puntos: ['Contrato', 'Alta en la Seguridad Social', 'Contestar al cliente'] }] },
  ],
  conta_crm_respuesta: [
    { id: 're1', account_id: 'c', nombre: 'Hemos recibido tu mensaje', area: 'General', texto: 'Hola {nombre}: lo hemos recibido. Te contestamos hoy mismo.\n\n{yo}, de {despacho}', cambiado_at: dia(-2), archivado_at: null },
    { id: 're2', account_id: 'c', nombre: 'Importe del trimestre', area: 'Fiscal', texto: 'Hola {nombre}: el IVA de este trimestre sale a [importe] y se cobra el [día].', cambiado_at: dia(-5), archivado_at: null },
  ],
  conta_crm_regla: [{ id: 'rg1', account_id: 'c', objeto_id: 'o3', nombre: 'Si pasan 3 días sin respuesta, crear la tarea de llamar', activa: true, archivado_at: null, disparador: { tipo: 'dias_sin_actividad', dias: 3 }, condiciones: [{ campo: 'paso_id', op: 'igual', valor: 'v-propuesta_enviada' }], acciones: [{ tipo: 'crear_tarea', titulo: 'Llamar a {nombre}', dias_vence: 1, responsable: 'responsable' }] },
    { id: 'rg2', account_id: 'c', objeto_id: 'o3', nombre: 'Pedir el DNI y los datos fiscales', activa: true, archivado_at: null, disparador: { tipo: 'entra_paso', paso_id: 'n-pedir' }, condiciones: [], acciones: [{ tipo: 'crear_tarea', titulo: 'Pedir los datos fiscales a {nombre}', dias_vence: 0, responsable: 'responsable' }] },
    { id: 'rg3', account_id: 'c', objeto_id: 'o3', nombre: 'Avisar', activa: true, archivado_at: null, disparador: { tipo: 'entra_paso', paso_id: 'n-pedir', solo_si_sigue: true }, condiciones: [], acciones: [{ tipo: 'esperar', dias: 5 }, { tipo: 'avisar', texto: '{nombre} sigue sin mandar sus datos' }] }],
  conta_crm_ejecucion: [{ id: 'ej1', regla_id: 'rg1', registro_id: 'v6', estado: 'esperando', despertar_at: dia(1, 9), creado_at: dia(-2), error: null }],
  conta_crm_canal_conversacion: [{ id: 'cv1', account_id: 'c', registro_id: 'v1', canal: 'whatsapp', contacto: '34600000101', estado: 'sin_contestar', ultima_entrada_at: dia(0), ultima_salida_at: null },
    { id: 'cv2', account_id: 'c', registro_id: 'v5', canal: 'whatsapp', contacto: '34600000105', estado: 'sin_contestar', ultima_entrada_at: dia(-3), ultima_salida_at: null }],
  conta_crm_paso: [
    ...PASOS.map((s, i) => ({ id: `c-${s.clave}`, account_id: 'c', embudo_id: 'circe', clave: s.clave, nombre: s.nombre, orden: (i + 1) * 10, color: s.color, dias_max: s.dias_max ?? null, cierre: s.cierre ?? null, archivado_at: null })),
    ...PASOS_VENTA.map(([clave, nombre, color, dias_max, cierre], i) => ({ id: `v-${clave}`, account_id: 'c', embudo_id: 'ven', clave, nombre, orden: (i + 1) * 10, color, dias_max, cierre, archivado_at: null })),
    ...PASOS_RENTA.map(([clave, nombre, color, dias_max, cierre, exige], i) => ({ id: `n-${clave}`, account_id: 'c', embudo_id: 'ren', clave, nombre, orden: (i + 1) * 10, color, dias_max, cierre, exige: exige ?? [], archivado_at: null })),
    ...PASOS_BX.map(([clave, nombre, cierre], i) => ({ id: `b-${clave}`, account_id: 'c', embudo_id: 'bxe', clave: `bx_${clave}`, nombre, orden: i, color: null, dias_max: null, cierre, archivado_at: null })),
    ...PASOS_COBRO.map(([clave, nombre, orden, dias_max, cierre]) => ({ id: `k-${clave}`, account_id: 'c', embudo_id: 'cob', clave, nombre, orden, color: null, dias_max, cierre, archivado_at: null })),
  ],
  conta_crm_registro: [
    c('r1', 'Reformas de Ejemplo SL', 'datos', 8, 'u3', 4), c('r2', 'Panadería Inventada SL', 'datos', 2, 'u2', 6), c('r3', 'Clínica Ficticia SLP', 'nombre', 1, 'u2', 1), c('r4', 'Muebles de Mentira SL', 'due', 1, 'u1', 2),
    c('r5', 'Transportes Supuestos SL', 'firma', 3, 'u3', 1), c('r6', 'Academia Imaginaria SL', 'registro', 14, 'u3', 1), c('r7', 'Estudio Hipotético SL', 'altas', 2, null, 0),
    c('r8', 'Talleres Supuestos SL', 'terminada', 5, 'u2', 0), c('r9', 'Bar de Mentira SL', 'terminada', 20, 'u1', 0),
    n('n1', 'Cafetería de Prueba SL', 'por_cargar', 1, 180), n('n2', 'Imprenta Imaginaria SL', 'por_cargar', 1, 95.5), n('n3', 'Clínica Ficticia SLP', 'cargado', 4, 320), n('n4', 'Muebles de Mentira SL', 'cargado', 4, 145),
    n('n5', 'Talleres Supuestos SL', 'devuelto', 5, 210, '2026-12', 'Sin fondos'), n('n6', 'Transportes Supuestos SL', 'aviso_1', 3, 390, '2026-11', 'Cuenta cancelada'),
    n('n7', 'Estudio Hipotético SL', 'cobrado', 3, 150), n('n8', 'Óptica Inventada SL', 'cobrado', 3, 88), n('n9', 'Gimnasio Ficticio SL', 'cobrado', 30, 240, '2026-11'), n('n10', 'Librería Hipotética SL', 'cerrado', 12, 60, '2026-11'),
    v('v1', 'Panadería Inventada SL', 'nuevos', 1, 1000, 'u1', 'sociedad', 'whatsapp'), v('v2', 'Persona Ficticia Uno', 'nuevos', 0, 48.4, 'u2', 'alta_autonomo', 'web'), v('v3', 'Talleres Supuestos SL', 'nuevos', 3, null, null, null, 'recomendacion', { telefono: null, correo: null }),
    v('v4', 'Estudio Hipotético SL', 'en_conversacion', 12, 726, 'u3', 'asesoria_online', 'llamada'), v('v5', 'Persona Ficticia Dos', 'en_conversacion', 5, 78.65, 'u2', 'renta', 'whatsapp'),
    v('v6', 'Clínica Ficticia SLP', 'propuesta_enviada', 2, 3600, 'u1', 'asesoria_online', 'recomendacion'), v('v7', 'Muebles de Mentira SL', 'propuesta_enviada', 4, 1000, 'u3', 'sociedad', 'web'),
    v('v8', 'Bar de Mentira SL', 'pagado', 1, 2100, 'u1', 'asesoria_online', 'recomendacion'), v('v9', 'Gimnasio Ficticio SL', 'descartado', 9, 400, 'u2', 'renta', 'web'),
    re('y1', 'Persona Inventada Cuatro', 'pedir', 1, 78.65, 'u2'), re('y2', 'Persona Inventada Cinco', 'pedir', 6, 78.65, 'u2'), re('y3', 'Persona Inventada Seis', 'pedir', 2, null, 'u1', { telefono: null, correo: null }),
    re('y4', 'Persona Inventada Siete', 'borrador', 2, null, 'u1'), re('y5', 'Persona Inventada Ocho', 'borrador', 1, 120, 'u3', { nif: 'X-INVENTADO' }), re('y6', 'Persona Inventada Nueve', 'visto', 1, 78.65, 'u1', { nif: 'X-INVENTADO' }), re('y7', 'Persona Inventada Diez', 'presentada', 3, 78.65, 'u1', { nif: 'X-INVENTADO' }),
    bx('b1', 'Óptica Inventada SL', 'a', 2, 500), bx('b2', 'Librería Hipotética SL', 'b', 6, 1200), bx('b3', 'Imprenta Imaginaria SL', 'c', 1, 900),
  ].filter(() => !vacia),
  conta_crm_actividad: [
    { id: 'h0', registro_id: 'v6', tipo: 'sistema', datos: { respuesta: 'acepta', texto: 'Ha aceptado el presupuesto P-NPQ234: Asesoría mensual, 3.600,00 €' }, origen: 'presupuesto', autor_id: null, at: dia(0, 9) },
    { id: 'h1', registro_id: 'v6', tipo: 'wa_entrada', datos: { texto: 'Lo estoy mirando con mi socio, mañana os digo.' }, origen: 'whatsapp', autor_id: null, at: dia(-1, 17) },
    { id: 'h2', registro_id: 'v6', tipo: 'cambio', datos: { cambios: { paso_id: { antes: 'v-en_conversacion', despues: 'v-propuesta_enviada' }, importe: { antes: null, despues: 3600 } } }, origen: 'pantalla', autor_id: 'u1', at: dia(-2, 10) },
    { id: 'h3', registro_id: 'v6', tipo: 'correo_salida', datos: { asunto: 'Propuesta', texto: 'Os adjunto la propuesta para poner al día la contabilidad.' }, origen: 'pantalla', autor_id: 'u1', at: dia(-2, 9) },
    { id: 'h4', registro_id: 'v6', tipo: 'llamada', datos: { texto: 'Dos ejercicios sin contabilizar. Quieren empezar en enero.' }, origen: 'pantalla', autor_id: 'u1', at: dia(-4, 11) },
    { id: 'h5', registro_id: 'v6', tipo: 'nota', datos: { texto: 'Viene recomendada por Bar de Mentira.' }, origen: 'pantalla', autor_id: 'u1', at: dia(-5, 11) },
    { id: 'h6', registro_id: 'v6', tipo: 'sistema', datos: { accion: 'creada', titulo: 'Clínica Ficticia SLP' }, origen: 'pantalla', autor_id: 'u1', at: dia(-5, 10) },
    { id: 'a1', registro_id: 'r1', tipo: 'nota', datos: { texto: 'El cliente prefiere firmar por la mañana.' }, autor_id: 'u2', at: dia(-6) }],
  conta_crm_tarea: [tarea('t1', 'Pedir el DNI de los dos socios', 'r1', dia(1, 18)), tarea('t2', 'Confirmar el domicilio social', 'r1', dia(-1, 18), { responsable_id: 'u3' }), tarea('t4', 'Enviar los estatutos a la notaría', 'r2', dia(0, 23)), tarea('t5', 'Pedir el DUE firmado', 'r4', dia(6, 18)), tarea('t6', 'Llamar al Registro', 'r6', dia(-3, 18), { responsable_id: 'u3' }),
    tarea('w1', 'Llamar', 'v1', dia(0, 23)), tarea('w2', 'Enviar el vídeo', 'v2', dia(1, 12), { responsable_id: 'u2' }), tarea('w4', 'Volver a llamar', 'v4', dia(-2, 12), { responsable_id: 'u3' }), tarea('w5', 'Resolver dudas', 'v5', dia(5, 12), { responsable_id: 'u2' }),
    tarea('w6', 'Repasar la propuesta', 'v6', dia(0, 23)), tarea('w7', 'Preguntar si la han visto', 'v7', dia(6, 12), { responsable_id: 'u3' }), tarea('w8', 'Llamar para cerrar', 'b1', dia(1, 12)),
    tarea('t3', 'Llamar por el cargo devuelto', 'n5', dia(1, 18), { responsable_id: 'u4', etiquetas: ['cobro_devuelto'] })],
}
const mensaje = (id: string, autor_id: string, autor: string, texto: string) => ({ id, tipo: 'mensaje', autor_id, autor, texto, menciones: [], menciona_equipos: [], respuesta_a: null, reacciones: {}, datos: {}, editado_at: null, borrado_at: null, creado_at: dia(-1), archivos: [], objeto: 'registro', objeto_id: 'r1', leido_hasta: null })
const tocar = (id: unknown, cambios: Fila) => { const f = tablas.conta_crm_registro.find((r) => r.id === id)!; Object.assign(f, cambios, { actualizado_at: new Date().toISOString() }) }
let borrador: Fila | null = null
const FIRMA: Fila = { ruta: 'x', archivo_nombre: 'Hoja_de_encargo_2026.pdf', titulo: 'Hoja de encargo 2026', huella: 'ab'.repeat(32), empresa: 'Asesoría Inventada SL', canales: ['correo'], caduca_at: dia(58), token: null, aperturas: 0, abierto_at: null, firmado_at: null, nombre: null, documento: null, cargo: null, ip: null, navegador: null }
let calendario: Fila | null = null
const ENVIO: Fila = { porque: null, por_hora: 60, en_horario: true, creado_at: dia(0, 9), terminado_at: null }
const envios = () => (tablas.envios ??= p.has('sinenvios') ? [] : [
  { ...ENVIO, id: 'en1', nombre: 'Campaña de renta', asunto: '¿Te hacemos la renta, {nombre}?', estado: 'en_marcha', empieza_at: dia(0, 0), cuantos: 214, enviados: 126, faltan: 85, fallos: 3, contestados: 19, bajas: 1 },
  { ...ENVIO, id: 'en2', nombre: 'Ayudas para autónomos', asunto: 'Una ayuda que te puede tocar', estado: 'parado', porque: 'Tu correo se ha desconectado. Vuelve a conectarlo en Canales y pulsa Seguir.', empieza_at: dia(-1, 9), cuantos: 60, enviados: 22, faltan: 38, fallos: 0, contestados: 2, bajas: 0 },
  { ...ENVIO, id: 'en3', nombre: 'Horario de Navidad', asunto: 'Nuestro horario estos días', estado: 'terminado', empieza_at: dia(-9, 9), terminado_at: dia(-9, 12), cuantos: 180, enviados: 178, faltan: 0, fallos: 2, contestados: 11, bajas: 1 }])
const AGENDA: Fila = { empresa_id: 'e1', embudo_id: 'ven', paso_id: 'v-en_conversacion', minutos: 30, margen: 10, antelacion_horas: 12, dias_vista: 30, sitio: 'llamada', donde: null, confirmar: true, recordar: true, activa: true,
  horario: [1, 2, 3, 4, 5].map((d) => ({ dia: d, desde: '09:30', hasta: '14:00' })) }
const CITA: Fila = { nota: null, telefono: null, correo: null, donde: null, origen: 'despacho', agenda: null, anulada_at: null, anulada_por: null }
/** Las de esta semana: el lunes, a esa hora de aquí. */
const enSemana = (d: number, h: number, m = 0) => { const x = new Date(); x.setDate(x.getDate() - ((x.getDay() + 6) % 7) + d); x.setHours(h, m, 0, 0); return x.toISOString() }
const citas = () => (tablas.citas ??= ([['Bar Imaginario', 0, 10, 0, 30, 'u1'], ['Comercio Ficticio', 1, 9, 30, 60, 'u3', 1], ['Persona Inventada', 1, 10, 0, 30, 'u1', 1], ['Taller Supuesto', 2, 12, 0, 45, 'u4'], ['Reformas Ejemplo', 3, 9, 30, 30, 'u1', 1], ['Clínica de Mentira', 3, 9, 30, 30, 'u3'], ['Hostal Inventado', 3, 16, 30, 90, 'u2'], ['Panadería Ficticia', 4, 11, 0, 15, 'u1', 1]] as [string, number, number, number, number, string, 1?][])
  .map(([titulo, d, h, m, largo, user_id, suya], i) => ({ ...CITA, id: `ci${i + 1}`, registro_id: `v${i + 1}`, user_id, titulo, desde: enSemana(d, h, m), hasta: enSemana(d, h, m + largo), sitio: 'llamada', ...(suya && { origen: 'cliente', agenda: 'Primera consulta', telefono: '600 000 001', correo: 'cliente@ejemplo.invalid' }) }))
  .concat([{ ...CITA, id: 'ci99', registro_id: null, user_id: 'u1', titulo: 'Kiosco de Prueba', desde: enSemana(2, 10), hasta: enSemana(2, 10, 30), sitio: 'llamada', origen: 'cliente', agenda: 'Primera consulta', anulada_at: dia(0), anulada_por: 'cliente' } as never]))
const RPC: Record<string, (a: Fila) => unknown> = {
  conta_crm_canal_personas: () => PERSONAS,
  conta_crm_mover: ({ p_registro, p_paso }) => { if (p_registro === falla) throw new Error('CRM: no puedes mover esa ficha.'); tocar(p_registro, { paso_id: p_paso, embudo_id: tablas.conta_crm_paso.find((s) => s.id === p_paso)!.embudo_id, paso_desde: new Date().toISOString() }); return null },
  conta_crm_archivar: ({ p_registro }) => { tocar(p_registro, { archivado_at: new Date().toISOString() }); return null },
  conta_crm_crear_registro: ({ p_ficha }) => { const f = p_ficha as Fila; const id = `z${tablas.conta_crm_registro.length}`;
    const suyo = tablas.conta_crm_embudo.find((e) => e.clave === f.embudo && e.objeto_id === 'o3' && e.id !== 'ven');
    if (suyo) { tablas.conta_crm_registro.push({ ...v(id, f.titulo as string, 'x', 0, null, null, null, null, { telefono: null, correo: null }), ...f, embudo_id: suyo.id, paso_id: tablas.conta_crm_paso.find((s) => s.embudo_id === suyo.id)!.id }); return id }
    if (f.embudo === 'ventas') { tablas.conta_crm_registro.push({ ...v(id, f.titulo as string, 'nuevos', 0, null, null, null, null, { telefono: null, correo: null }), ...f }); return id } tablas.conta_crm_registro.push({ ...c(id, 'x', 'datos', 0, null, 0), ...f }); return id },
  conta_crm_registrar_actividad: ({ p_registro, p_tipo, p_datos }) => { const id = `h${100 + tablas.conta_crm_actividad.length}`; tablas.conta_crm_actividad.unshift({ id, registro_id: p_registro, tipo: p_tipo, datos: p_datos, origen: 'pantalla', autor_id: 'u1', at: dia(0) }); return id },
  conta_crm_respuesta_destino: ({ p_registro }) => [{ conversacion_id: null, contacto: tablas.conta_crm_registro.find((r) => r.id === p_registro)?.correo ?? null, asunto: '', en_hilo: false, puedes: true }],
  // EMB5 · El presupuesto. ?sintpv=1: ninguna cobra con enlace. v4 ya tiene uno mandado y abierto; v8, uno pagado y otro sin valor.
  conta_crm_presupuesto_formas: () => [{ id: 'e1', nombre: 'Asesoría Inventada', titular: 'Asesoría Inventada SL', enlace: !p.has('sintpv'), metodos: p.has('sintpv') ? [] : ['tarjeta', 'bizum'], iban: 'ES0000000000000000000000' }, { id: 'e2', nombre: 'Gestoría de Mentira', titular: 'Gestoría de Mentira SL', enlace: false, metodos: [], iban: null }],
  conta_crm_presupuestos: ({ p_registro }) => (tablas.presupuestos ??= [
    { id: 'pr1', registro_id: 'v4', referencia: 'P-ABC234', concepto: 'Asesoría mensual', importe_cent: 72600, forma: 'enlace', estado: 'enviado', canales: ['correo'], enviado_at: dia(-1, 10), pagado_at: null, pagado_cent: null, metodo: null, token: 'f'.repeat(64), aperturas: 2, abierto_at: dia(0, 9), aceptado_at: null, rechazado_at: null, rechazo_motivo: null },
    { id: 'pr4', registro_id: 'v6', referencia: 'P-NPQ234', concepto: 'Asesoría mensual', importe_cent: 360000, forma: 'transferencia', estado: 'enviado', canales: ['correo'], enviado_at: dia(-2, 9), pagado_at: null, pagado_cent: null, metodo: null, token: 'c'.repeat(64), aperturas: 3, abierto_at: dia(0, 9), aceptado_at: dia(0, 9), rechazado_at: null, rechazo_motivo: null },
    { id: 'pr5', registro_id: 'v7', referencia: 'P-RST678', concepto: 'Creación de sociedad', importe_cent: 100000, forma: 'enlace', estado: 'enviado', canales: ['whatsapp'], enviado_at: dia(-4, 9), pagado_at: null, pagado_cent: null, metodo: null, token: 'd'.repeat(64), aperturas: 1, abierto_at: dia(-1, 9), aceptado_at: null, rechazado_at: dia(-1, 9), rechazo_motivo: 'Me lo hace un conocido' },
    { id: 'pr2', registro_id: 'v8', referencia: 'P-DEF567', concepto: 'Asesoría mensual', importe_cent: 210000, forma: 'enlace', estado: 'pagado', canales: ['correo', 'whatsapp'], enviado_at: dia(-3, 10), pagado_at: dia(-1, 12), pagado_cent: 210000, metodo: 'bizum', token: null, aperturas: 1, abierto_at: dia(-1, 12) },
    { id: 'pr3', registro_id: 'v8', referencia: 'P-GHJ892', concepto: 'Asesoría mensual', importe_cent: 240000, forma: 'enlace', estado: 'anulado', canales: ['correo'], enviado_at: dia(-6, 10), pagado_at: null, pagado_cent: null, metodo: null, token: null, aperturas: 0, abierto_at: null }]).filter((x) => x.registro_id === p_registro),
  // EMB9 · Con líneas. ?sintarifa=1: el despacho aún no ha puesto la suya.
  conta_crm_tarifa: () => [{ empresa_id: 'e1', con_iva: false, iva: 21, servicios: p.has('sintarifa') ? [] : [
    ['n1', 'servicio', 'Asesoría autónomo · Básica', 'IVA, IRPF y dudas por correo', 'fijo', 5000, 'mes'], ['n2', 'servicio', 'Asesoría autónomo · Completa', 'IVA, IRPF, renta y llamadas', 'fijo', 7500, 'mes'], ['s2', 'servicio', 'Alta de autónomo', null, 'fijo', 4000, 'vez'],
    ['s3', 'servicio', 'Nóminas', null, 'tramos', null, 'mes'], ['k1', 'paquete', 'Sociedad, todo incluido', 'Asesoría de sociedad, Nóminas, Cuentas anuales', 'fijo', 180000, 'anio']]
    .map(([clave, tipo, nombre, detalle, forma, precio_cent, periodo]) => ({ clave, tipo, nombre, detalle, forma, precio_cent, periodo })) }, { empresa_id: 'e2', con_iva: true, iva: 21, servicios: [] }],
  conta_crm_presupuesto_preparar_lineas: ({ p_registro, p_empresa, p_concepto, p_lineas, p_forma }) => { const cent = totalDe(p_lineas as LineaPresupuesto[])
    borrador = { id: `pr${Date.now()}`, registro_id: p_registro, company_id: p_empresa, referencia: 'P-KLM345', concepto: p_concepto, importe_cent: cent, lineas: p_lineas, forma: p_forma, token: 'a'.repeat(64) }
    return { id: borrador.id, referencia: 'P-KLM345', enlace: borrador.token, iban: p_forma === 'enlace' ? null : 'ES0000000000000000000000', titular: 'Asesoría Inventada SL', importe_cent: cent } },
  conta_crm_presupuesto_mandar: ({ p_canales, p_texto, p_paso }) => {
    const b = borrador!
    if (b.token && !String(p_texto).includes(String(b.token))) throw new Error('Al mensaje le falta el enlace del presupuesto.')
    for (const x of tablas.presupuestos) if (x.registro_id === b.registro_id && x.estado === 'enviado') x.estado = 'anulado'
    tablas.presupuestos.unshift({ ...b, estado: 'enviado', canales: p_canales, enviado_at: new Date().toISOString(), pagado_at: null, pagado_cent: null, metodo: null, aperturas: 0, abierto_at: null })
    tocar(b.registro_id, { importe: Number(b.importe_cent) / 100, ...(p_paso ? { paso_id: p_paso, paso_desde: new Date().toISOString() } : {}) })
    return { referencia: b.referencia, no_pasa: null } },
  conta_crm_presupuesto_pagado: ({ p_presupuesto, p_metodo }) => {
    const x = tablas.presupuestos.find((y) => y.id === p_presupuesto)!, f = tablas.conta_crm_registro.find((r) => r.id === x.registro_id)!
    Object.assign(x, { estado: 'pagado', pagado_at: new Date().toISOString(), pagado_cent: x.importe_cent, metodo: p_metodo }); tocar(f.id, { paso_id: 'v-pagado', paso_desde: new Date().toISOString() })
    tablas.conta_crm_actividad.unshift({ id: `h${Date.now()}`, registro_id: f.id, tipo: 'pago', datos: { texto: `${Number(x.importe_cent) / 100} € con ${p_metodo}: ${x.concepto} (${x.referencia})` }, origen: 'presupuesto', autor_id: 'u1', at: new Date().toISOString() })
    tablas.conta_crm_tarea.push(tarea(`tp${Date.now()}`, `Hacer la factura de ${f.titulo}: ${x.concepto}`, f.id as string, dia(1, 23))); return null },
  conta_crm_presupuesto_sin_efecto: ({ p_presupuesto }) => { tablas.presupuestos.find((y) => y.id === p_presupuesto)!.estado = 'anulado'; return null },
  // EMB7 · La firma. v4 tiene una hoja firmada y otra sin valor; en v6 se manda.
  conta_crm_firmas: ({ p_registro }) => (tablas.firmas ??= [
    { ...FIRMA, id: 'fi1', registro_id: 'v4', archivo_id: 'f2', estado: 'firmado', enviado_at: dia(-2, 10), aperturas: 2, abierto_at: dia(-1, 12), firmado_at: dia(-1, 12), nombre: 'Persona Inventada', documento: '00000000T', cargo: 'Administradora', ip: '203.0.113.7', navegador: 'Navegador inventado 1.0' },
    { ...FIRMA, id: 'fi2', registro_id: 'v4', archivo_id: 'f2', estado: 'anulado', enviado_at: dia(-3, 10) }]).filter((x) => x.registro_id === p_registro),
  conta_crm_firma_preparar: ({ p_archivo, p_titulo, p_huella, p_descarga }) => {
    if (!/^[0-9a-f]{64}$/.test(String(p_huella)) || p_descarga !== 'a.b.c') throw new Error('Huella o llave mal.')
    borrador = { ...FIRMA, id: `fi${Date.now()}`, registro_id: 'v6', archivo_id: p_archivo, titulo: p_titulo, token: 'b'.repeat(64) }; return { id: borrador.id, token: borrador.token, caduca_at: borrador.caduca_at } },
  conta_crm_firma_mandar: ({ p_canales, p_texto }) => {
    if (!String(p_texto).includes(`/firmar.html?t=${borrador!.token}`)) throw new Error('Al mensaje le falta el enlace para firmar.')
    for (const x of tablas.firmas) if (x.archivo_id === borrador!.archivo_id && x.estado === 'enviado') Object.assign(x, { estado: 'anulado', token: null })
    tablas.firmas.unshift({ ...borrador!, estado: 'enviado', canales: p_canales, enviado_at: new Date().toISOString() }); return { no_pasa: null } },
  conta_crm_firma_sin_efecto: ({ p_firma }) => { Object.assign(tablas.firmas.find((y) => y.id === p_firma)!, { estado: 'anulado', token: null }); return null },
  // EMB8 · Los formularios. ?sinformularios=1: aún no hay ninguno.
  // CHW1 · El chat de la web.
  conta_crm_chats_web: () => (tablas.chats ??= []),
  conta_crm_chat_web_guardar: (a) => {
    const l = (tablas.chats ??= []), x = a.p as Fila, ya = l.find((c) => c.id === x.id)
    if (x.quitar) { tablas.chats = l.filter((c) => c !== ya); return x.id }
    if (ya) Object.assign(ya, x); else l.push({ visitas: 0, ultima_at: null, abierto: true, token: 'c'.repeat(32), ...x, id: 'cw1' })
    return 'cw1'
  },
  conta_crm_chat_web_responder: (a) => { (tablas.conta_crm_canal_mensaje ??= []).push({ id: `mw${tablas.conta_crm_canal_mensaje.length}`, conversacion_id: a.p_conversacion, direccion: 'salida', texto: a.p_texto, estado: 'enviado', momento_at: new Date().toISOString() }); return 'mw' },
  conta_crm_formularios: () => (tablas.formularios ??= p.has('sinformularios') ? [] : [
    { id: 'fo1', nombre: 'Alta de autónomo', titulo: 'Tus datos para el alta', texto: 'Con esto preparamos tu alta. Son dos minutos.', gracias: null, empresa_id: 'e1', embudo_id: 'ven', paso_id: 'v-en_conversacion', responsable_id: 'u3', token: 'a'.repeat(32), activo: true, envios: 7, ultimo_at: dia(-1, 10),
      campos: [['titulo', 'Nombre y apellidos', true], ['nif', 'NIF o NIE', true], ['telefono', 'Teléfono', true], ['correo', 'Correo electrónico', false], ['datos.servicio', '¿Qué necesitas?', true], ['mensaje', '¿Algo más?', false]].map(([campo, etiqueta, obligatorio]) => ({ campo, etiqueta, obligatorio })) },
    { id: 'fo2', nombre: 'Contacto de la web', titulo: 'Cuéntanos qué necesitas', texto: null, gracias: null, empresa_id: 'e1', embudo_id: 'ven', paso_id: 'v-nuevos', responsable_id: null, token: 'b'.repeat(32), activo: false, envios: 0, ultimo_at: null,
      campos: [['titulo', 'Nombre', true], ['correo', 'Correo electrónico', true], ['mensaje', '¿En qué te podemos ayudar?', true]].map(([campo, etiqueta, obligatorio]) => ({ campo, etiqueta, obligatorio })) }]),
  conta_crm_formulario_guardar: ({ p: x }) => { const f = x as Fila, l = tablas.formularios
    if (f.quitar) { tablas.formularios = l.filter((y) => y.id !== f.id); return f.id }
    const ya = l.find((y) => y.id === f.id); if (ya) { Object.assign(ya, f); return f.id }
    l.push({ token: 'c'.repeat(32), envios: 0, ultimo_at: null, ...f, id: `fo${l.length + 1}` }); return `fo${l.length}` },
  conta_crm_formulario_para: () => `/formulario.html?t=${'a'.repeat(32)}&f=${'d'.repeat(32)}`,
  conta_crm_documento_firma_guardar: ({ p_empresa, p: x }) => { const l = tablas.conta_crm_documento_firma.filter((y) => y.company_id !== p_empresa); tablas.conta_crm_documento_firma = (x as Fila).quitar ? l : [...l, { account_id: 'c', company_id: p_empresa, ...(x as Fila) }]; return null },
  // EMB9 · Las plantillas de documento. ?sinplantillas=1: aún no hay ninguna.
  conta_crm_documento_plantilla_guardar: ({ p: x }) => { const f = x as Fila, l = tablas.conta_crm_documento_plantilla, ya = l.find((y) => y.id === f.id)
    if (f.quitar) { ya!.archivado_at = dia(0); return f.id }
    if (ya) { Object.assign(ya, f, { cambiado_at: dia(0) }); return f.id }
    l.push({ account_id: 'c', cambiado_at: dia(0), archivado_at: null, ...f, id: `dp${l.length + 1}` }); return `dp${l.length}` },
  // EMB10 · Los envíos. ?sinenvios=1: aún no hay ninguno.
  conta_crm_envio_a_quien: ({ p: a }) => { const x = a as { registros?: string[]; embudo_id?: string; pasos?: string[]; responsable_id?: string | null }, vistos = new Set<unknown>()
    return tablas.conta_crm_registro.filter((r) => !r.archivado_at && (x.registros ? x.registros.includes(r.id as string) : r.embudo_id === x.embudo_id && x.pasos!.includes(r.paso_id as string) && (!x.responsable_id || r.responsable_id === x.responsable_id)))
      .map((r) => { const contacto = (r.correo as string | null) ?? null, motivo = !contacto ? 'sin_correo' : r.id === 'v3' ? 'baja' : vistos.has(contacto) ? 'repetido' : null; vistos.add(contacto); return { registro_id: r.id, nombre: r.titulo, contacto, motivo } }) },
  conta_crm_envio_mandar: ({ p: x }) => { const f = x as Fila; envios().unshift({ ...ENVIO, id: f.id, nombre: f.nombre, asunto: f.asunto, estado: 'en_marcha', empieza_at: f.empieza_at ?? dia(0), cuantos: f.cuantos, enviados: 0, faltan: f.cuantos, fallos: 0, contestados: 0, bajas: 0 }); return { id: f.id, van: f.cuantos, repetido: false } },
  conta_crm_envio_accion: ({ p_envio, p_que }) => { const e = envios().find((x) => x.id === p_envio)!; e.estado = { parar: 'parado', seguir: 'en_marcha', cancelar: 'cancelado' }[p_que as string]; return e.estado },
  conta_crm_envios: () => ({ bajas: p.has('sinenvios') ? 0 : 2, envios: envios() }),
  conta_crm_envio_detalle: ({ p_envio }) => { const e = envios().find((x) => x.id === p_envio)!
    return { id: e.id, nombre: e.nombre, asunto: e.asunto, texto: 'Hola, {nombre}:\n\nEl 8 de abril empieza la campaña de la renta. Si quieres que te la hagamos, contesta a este correo y te decimos qué necesitamos.\n\nUn saludo.', empresa_id: 'e1',
      destinos: ['Persona Inventada', 'Comercio Ficticio', 'Bar Imaginario', 'Taller Supuesto', 'Clínica de Mentira', 'Reformas Ejemplo', 'Hostal Inventado', 'Panadería Ficticia'].map((nombre, i) => ({ registro_id: `v${i + 1}`, nombre, contacto: `cliente${i + 1}@ejemplo.invalid`,
        como: i < 5 ? 'enviado' : i === 5 ? 'fallo' : 'pendiente', motivo: i === 5 ? 'El buzón no existe' : null, at: i < 6 ? dia(0, 10) : null, contesto: i === 1 || i === 3, baja: false })) } },
  // EMB11 · Las citas. ?sinagendas=1: aún no hay ninguna agenda.
  conta_crm_agendas: () => (tablas.agendas ??= p.has('sinagendas') ? [] : [
    { ...AGENDA, id: 'ag1', nombre: 'Primera consulta', titulo: 'Reserva tu primera consulta', texto: 'Te llamamos y te decimos qué necesitas. Es gratis.', personas: ['u1', 'u3'], token: 'a'.repeat(32), citas: 9 },
    { ...AGENDA, id: 'ag2', nombre: 'Firma en la oficina', titulo: 'Ven a firmar', texto: null, sitio: 'oficina', donde: 'Calle Inventada, 1', minutos: 45, personas: ['u4'], token: 'b'.repeat(32), activa: false, citas: 1 }]),
  conta_crm_agenda_guardar: ({ p: x }) => { const f = x as Fila, l = tablas.agendas, ya = l.find((y) => y.id === f.id)
    if (f.quitar) { tablas.agendas = l.filter((y) => y.id !== f.id); return f.id }
    if (ya) { Object.assign(ya, f); return f.id }
    l.push({ ...AGENDA, token: 'c'.repeat(32), citas: 0, ...f, id: `ag${l.length + 1}` }); return `ag${l.length}` },
  conta_crm_citas: ({ p_desde, p_hasta }) => citas().filter((x) => String(x.desde) >= String(p_desde) && String(x.desde) < String(p_hasta)),
  conta_crm_cita_guardar: ({ p: x }) => { const f = x as Fila, ya = citas().find((y) => y.id === f.id)
    if (f.anular) { Object.assign(ya!, { anulada_at: dia(0), anulada_por: 'despacho' }); return { id: f.id, correo: f.avisar } }
    const hasta = new Date(Date.parse(f.desde as string) + Number(f.minutos) * 60_000).toISOString()
    const choca = citas().find((y) => y !== ya && !y.anulada_at && y.user_id === f.user_id && String(y.desde) < hasta && String(y.hasta) > String(f.desde))
    if (choca && !f.encima) return { ocupada: `A esa hora ya hay una cita con ${choca.titulo}` }
    if (ya) Object.assign(ya, { ...f, id: ya.id, registro_id: ya.registro_id, hasta }); else citas().push({ ...CITA, ...f, id: `ci${citas().length + 1}`, registro_id: f.registro_id ?? null, hasta })
    return { id: 'ci', correo: f.avisar } },
  conta_crm_calendario_mio: ({ p: x }) => { const f = x as Fila, y = (calendario ??= { token: 'e'.repeat(32), de: p.has('concalendario') ? 'Google' : null, leido_at: p.has('concalendario') ? dia(0, 10) : null, error: null, ocupado: p.has('concalendario') ? 31 : 0 })
    if (f.url) Object.assign(y, { de: 'Google', leido_at: dia(0, 10), ocupado: 31 }); if (f.quitar) Object.assign(y, { de: null, leido_at: null, ocupado: 0 }); if (f.enlace_nuevo) y.token = 'f'.repeat(32); return y },
  conta_crm_mandar_mensaje: ({ p_canal }) => { if (p_canal === 'correo') throw new Error('No tienes un correo conectado al CRM.'); return 'm9' },
  conta_crm_tareas: ({ p_filtro }) => tablas.conta_crm_tarea.filter((t) => t.registro_id === (p_filtro as Fila).registro_id && t.estado !== 'hecha'),
  conta_crm_tarea_crear: ({ p_datos }) => { const x = p_datos as Fila; const id = `t${tablas.conta_crm_tarea.length + 1}`; tablas.conta_crm_tarea.push(tarea(id, x.titulo as string, x.registro_id as string, x.vence_at as string)); return id },
  conta_crm_comentarios: ({ p_id }) => (p_id === 'r1' ? [mensaje('m1', 'u3', 'Luis Ficticio', 'Falta el DNI de los dos socios. Se lo he vuelto a pedir.')] : []),
  conta_crm_guardar_embudo: ({ p_embudo }) => {
    const e = p_embudo as { id?: string; nombre: string; pasos: Fila[]; quitar: { paso_id: string; a: string }[]; reglas_fuera: string[]; motivos: Fila[] }
    const id = e.id ?? `emb${tablas.conta_crm_embudo.length}`, ref = (x: unknown) => String(x).replace(/^nuevo:/, `${id}-`)
    if (e.id) tablas.conta_crm_embudo.find((x) => x.id === id)!.nombre = e.nombre
    else tablas.conta_crm_embudo.push({ id, account_id: 'c', objeto_id: 'o3', clave: id, nombre: e.nombre, archivado_at: null })
    for (const q of e.quitar) { for (const r of tablas.conta_crm_registro) if (r.paso_id === q.paso_id) r.paso_id = ref(q.a) }
    tablas.conta_crm_paso = tablas.conta_crm_paso.filter((x) => x.embudo_id !== id)
    e.pasos.forEach((x, i) => {
      const paso = (x.id as string | undefined) ?? `${id}-${x.nuevo}`
      tablas.conta_crm_paso.push({ id: paso, account_id: 'c', embudo_id: id, clave: paso, nombre: x.nombre, orden: (i + 1) * 10, color: x.color, dias_max: x.dias_max, cierre: x.cierre, exige: x.exige, archivado_at: null })
      for (const r of x.reglas as Fila[]) {
        const fila = { ...(JSON.parse(JSON.stringify(r).replaceAll('nuevo:', `${id}-`)) as Fila), account_id: 'c', objeto_id: 'o3', archivado_at: null }
        const ya = tablas.conta_crm_regla.find((y) => y.id === r.id)
        if (ya) Object.assign(ya, fila); else tablas.conta_crm_regla.push({ id: `rg${tablas.conta_crm_regla.length + 1}`, ...fila })
      }
    })
    for (const r of tablas.conta_crm_regla) if (e.reglas_fuera.includes(r.id as string)) r.archivado_at = dia(0)
    tablas.conta_crm_atributo.find((x) => x.clave === 'motivo_perdida')!.opciones = { opciones: e.motivos }
    return id
  },
  conta_crm_quitar_embudo: ({ p_embudo }) => {
    const abiertos = tablas.conta_crm_paso.filter((x) => x.embudo_id === p_embudo && !x.cierre).map((x) => x.id), n = tablas.conta_crm_registro.filter((r) => !r.archivado_at && abiertos.includes(r.paso_id)).length
    if (n) throw new Error(`Quedan ${n} sin cerrar en este embudo. Pásalas a otro o ciérralas antes de quitarlo.`)
    tablas.conta_crm_embudo.find((x) => x.id === p_embudo)!.archivado_at = dia(0); return null
  },
  conta_crm_cobro_ajuste_leer: ({ p_company }) => ({ encendido: p_company === 'e1' && !vacia, tarea_para: 'u4', tarea_para_nombre: 'Marta Supuesta', tarea_dias: 2, cambiado_at: null, cambiado_nombre: null, puede_cambiar: true }),
  conta_crm_cobranza_ajuste_leer: () => ({ encendida: true, dias_vence: 7, cambiado_at: null, puede_cambiar: true }),
}
Object.assign(RPC, RPC_WA, RPC_PEDIDOS)
Object.assign(tablas, { conta_crm_canal_mensaje: MENSAJES, conta_crm_cliente_estado: CLIENTES, conta_crm_fuente: CONTACTOS })
const valor = (f: Fila, k: string) => (k.startsWith('datos->>') ? (f.datos as Fila | undefined)?.[k.slice(8)] : f[k])
function consulta(nombre: string) {
  const filtros: ((f: Fila) => boolean)[] = []
  let cambios: Fila | null = null, una = false, tramo: [number, number] | null = null
  const q: Record<string, unknown> = {
    then: (ok: (r: unknown) => unknown) => {
      let r = (tablas[nombre] ??= []).filter((f) => filtros.every((x) => x(f)))
      if (cambios && r.some((f) => f.id === falla)) r = []
      if (cambios) for (const f of r) Object.assign(f, cambios, { actualizado_at: new Date(Date.now() + 1).toISOString() })
      if (tramo) r = r.slice(tramo[0], tramo[1] + 1)
      return Promise.resolve({ data: una ? r[0] ?? null : structuredClone(r), error: null }).then(ok)
    },
    update: (x: Fila) => { cambios = x; return q },
    upsert: (x: Fila) => { const l = (tablas[nombre] ??= []), ya = l.find((y) => y.account_id === x.account_id); if (ya) Object.assign(ya, x); else l.push({ pausadas: false, mensajes_encendido: false, tope_mensajes_hora: 60, ...x }); return q },
    insert: (x: Fila) => { const f = { id: `nuevo${(tablas[nombre] ??= []).length + 1}`, creado_at: dia(0), archivado_at: null, ...x }; tablas[nombre].push(f); filtros.push((y) => y.id === f.id); return q },
    eq: (k: string, v: unknown) => { filtros.push((f) => valor(f, k) === v); return q },
    in: (k: string, v: unknown[]) => { filtros.push((f) => v.includes(valor(f, k))); return q },
    is: (k: string, v: unknown) => { filtros.push((f) => (valor(f, k) ?? null) === v); return q },
    not: (k: string, op: string, x: string | null) => { if (op === 'is') filtros.push((f) => (f[k] ?? null) !== x); else filtros.push((f) => !String(x).includes(`"${f[k]}"`)); return q },
    gte: (k: string, x: string) => { filtros.push((f) => String(f[k]) >= x); return q },
    range: (a: number, b: number) => { tramo = [a, b]; return q },
    maybeSingle: () => { una = true; return q }, single: () => { una = true; return q },
  }
  for (const m of ['select', 'order', 'limit', 'or', 'lte', 'neq', 'contains', 'ilike']) q[m] = () => q
  return q
}
export const isSupabaseEnabled = true
export const supabase = {
  from: consulta,
  rpc: async (nombre: string, a: Fila) => { if (p.has('lento') && nombre === 'conta_crm_cobro_ajuste_leer') await new Promise((r) => setTimeout(r, 3000)); if (p.has('mover') && nombre === 'conta_crm_mover') await new Promise((r) => setTimeout(r, 900)); try { return { data: RPC[nombre] ? RPC[nombre](a) : RPC_TRABAJO[nombre] ? RPC_TRABAJO[nombre](a) : RPC_BANDEJA[nombre]?.(a) ?? null, error: null } } catch (e) { return { data: null, error: { message: (e as Error).message } } } },
  auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  functions: { invoke: async (nombre: string, { body }: { body: Fila }) => ({ data: nombre === 'conta-crm-wa-plantillas' ? conMeta(body) : { ok: false, texto: 'Aquí no.' }, error: null }) },
  storage: { from: (cubo: string) => ({ upload: async (_: string, a: File) => { (window as unknown as { subidos: File[] }).subidos = [...((window as unknown as { subidos?: File[] }).subidos ?? []), a]; return { error: null } }, createSignedUrls: async () => ({ data: [], error: null }), createSignedUrl: async () => ({ data: { signedUrl: 'http://base.invalid/x?token=a.b.c' }, error: null }), download: async () => ({ data: cubo === 'company-logos' ? await logotipo() : new Blob(['pdf inventado']), error: null }) }) },
  channel: () => { const x = { on: () => x, subscribe: () => x, unsubscribe: () => undefined }; return x }, removeChannel: () => undefined,
}
