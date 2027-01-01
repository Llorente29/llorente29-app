// CRML1 · Los datos inventados de la Bandeja y de la lista de Clientes. Ni un nombre ni un correo de verdad.
type Fila = Record<string, unknown>
const h = (n: number) => new Date(Date.now() - n * 3_600_000).toISOString()
const E = (n: string) => `${n}@despacho.example`
const conv = (id: string, nombre: string, contacto: string, horas: number, asunto: string | null, texto: string, etiquetas: string[], x: Fila = {}): Fila => ({
  id, canal: 'correo', contacto, nombre, registro_id: null, responsable: null, estado: 'sin_contestar', ultima_entrada_at: h(horas), ultima_salida_at: null, avisada_at: null, cliente_nombre: null,
  ultimo_at: h(horas), ultimo_direccion: 'entrada', ultimo_asunto: asunto, ultimo_texto: texto, adjuntos: false, etiquetas, mensajes: 1,
  ficha_titulo: null, ficha_correo: null, ficha_telefono: null, ficha_paso: null, ficha_responsable: null, ficha_importe: null, ...x })
export const CONVERSACIONES: Fila[] = [
  conv('c1', 'Persona Inventada', 'persona@correo.example', 1, 'Re: Borradores de nóminas de diciembre', 'Está todo bien. ¿Cuándo salen las transferencias?', [E('laboral'), E('cesarejemplo'), E('altas')], { registro_id: 'v1', ficha_titulo: 'Persona Inventada', ficha_paso: 'En conversación', responsable: 'u4', adjuntos: true, mensajes: 8 }),
  conv('c2', 'Comercio Ficticio', 'hola@comercio.example', 5, 'Facturas de compras de diciembre y una duda larga sobre el IVA de los portes de noviembre', 'Os mando las que faltaban. Mirad la segunda, que no sé si vale.', [E('facturas')], { cliente_nombre: 'Comercio Ficticio, S.L.', adjuntos: true, mensajes: 3 }),
  conv('c3', 'Bar Imaginario', '+34600000003', new URLSearchParams(window.location.search).has('waviejo') ? 70 : 7, null, '¿Me podéis llamar esta tarde?', [], { canal: 'whatsapp', registro_id: 'v3', ficha_titulo: 'Bar Imaginario', ficha_paso: 'Presupuesto enviado', responsable: 'u1' }),
  conv('c4', 'Taller Supuesto', 'taller@correo.example', 9, 'Certificado de estar al corriente', 'Lo necesito para una subvención, antes del viernes.', [E('altas'), 'Urgente'], { responsable: 'u3' }),
  conv('c5', 'Boletín Inventado', 'avisos@boletin.example', 12, 'Novedades fiscales de enero', 'Todo lo que cambia el año que viene.', [E('contacto')]),
  conv('c6', 'Clínica de Mentira', 'clinica@correo.example', 26, 'Baja de una trabajadora', 'Adjunto el parte. ¿Lo tramitáis vosotros?', [E('laboral')], { registro_id: 'v5', ficha_titulo: 'Clínica de Mentira', responsable: 'u4', estado: 'contestada', ultimo_direccion: 'salida', ultimo_texto: 'Sí, hoy mismo. Os aviso en cuanto esté.', ultima_salida_at: h(25), adjuntos: true, mensajes: 4 }),
  conv('c7', 'Reformas Ejemplo', 'reformas@correo.example', 30, 'Presupuesto', 'Me parece bien. ¿Cómo lo firmo?', [E('contacto')], { estado: 'contestada', ultima_salida_at: h(29) }),
  conv('c8', 'Hostal Inventado', 'hostal@correo.example', 50, 'Alta de temporada', 'Empezamos en marzo con tres personas.', [E('laboral'), E('altas')], { estado: 'contestada', ultima_salida_at: h(49), responsable: 'u3' }),
]
export const MENSAJES: Fila[] = [
  { id: 'ms1', conversacion_id: 'c2', direccion: 'entrada', texto: 'Buenos días:\n\nOs mando las facturas que faltaban. Mirad la segunda, que no sé si vale.\n\nGracias.', asunto: 'Facturas de compras de diciembre y una duda larga sobre el IVA de los portes de noviembre', estado: 'recibido', error: null, momento_at: h(5), buzon_id: null, adjuntos: false, etiquetas: [E('facturas')], nuestra: E('facturas'), origen: null },
]
const cliente = (id: string, nombre: string, activo: boolean, mes: number | null, x: Fila = {}): Fila => ({ account_id: 'c', party_id: id, estado: activo ? 'activo' : 'inactivo', estimado: true, revisar: false,
  porque: activo ? `Cobro activo de la Gestoría Inventada (${mes} €/mes)` : 'Sin cobro activo', cobro_al_mes: mes, solo_renta: false, fuentes: 1, party: { name: nombre, tax_id: null, archived_at: null }, ...x })
export const CLIENTES: Fila[] = [cliente('p1', 'Bar Imaginario', true, 121), cliente('p2', 'Clínica de Mentira', true, 1210), cliente('p3', 'Comercio Ficticio', true, 84.7, { revisar: true }), cliente('p4', 'Hostal Inventado', false, null)]
export const CONTACTOS: Fila[] = CLIENTES.map((c, i) => ({ account_id: 'c', tipo: 'empresa', party_id: c.party_id, correo: `cliente${i + 1}@correo.example`, telefono: `+3460000000${i + 1}`, url: null, borrado_externo_at: null }))
export const RPC_BANDEJA: Record<string, (a: Fila) => unknown> = {
  // CHW1 · Con ?web, además, quien escribe por el chat de la web.
  conta_crm_canal_bandeja_entera: () => (!new URLSearchParams(location.search).has('web') ? CONVERSACIONES : [{ ...conv('w1', 'Persona Inventada', 'persona@correo.example #0a1b2c3d', 0, null, '¿Lleváis autónomos?', []), canal: 'web', registro_id: 'v1', ficha_titulo: 'Persona Inventada', ficha_paso: 'Nuevos' }, ...CONVERSACIONES]),
  conta_crm_chat_web_estado: () => ({ en_linea: !new URLSearchParams(location.search).has('ido'), visto_at: h(0), pagina: 'https://www.ejemplo.test/servicios/autonomos/', correo: 'persona@correo.example', telefono: null, por_correo: true }),
  conta_crm_canal_leidos: () => ({ desde: h(20), filas: [] }),
  conta_crm_canal_por_revisar: () => [],
  conta_crm_canal_personas: () => [['u1', 'Ana Ejemplo'], ['u3', 'Luis Ficticio'], ['u4', 'Marta Supuesta']].map(([user_id, nombre]) => ({ user_id, nombre, correo: E(nombre.split(' ')[0].toLowerCase()) })),
  conta_crm_canal_marcar_leido: () => 1,
  conta_crm_identidad_resumen: () => ({ sin_cliente: null, nuevas: [] }),
  conta_clientes_suspendidos: () => [],
}
