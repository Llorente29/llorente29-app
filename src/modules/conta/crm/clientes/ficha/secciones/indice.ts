// CRM27 · F1 · Aquí se apunta cada módulo: una línea por módulo (su fichero fichaCliente.ts). La ficha no se toca.
import '@/modules/conta/crm/clientes/ficha/secciones/fichaNucleo'
import '@/modules/conta/crm/clientes/ficha/secciones/fichaNotasCargo'
// FD12a · Sección «Obligaciones» (§4.9): lo próximo que vence, solo lectura.
import '@/modules/conta/crm/clientes/ficha/secciones/fichaObligaciones'
// FD15 · Secciones «Renta» (§4.12, la registra el módulo Renta) y «Certificados y notificaciones» (§4.13, Despacho/Certificados).
import '@/modules/conta/renta/fichaCliente'
import '@/modules/conta/certificados/fichaCliente'
// 21/12 · Sección «Contabilidad»: la de su empresa en Sumied (una sola ficha del cliente).
import '@/modules/conta/fichaCliente/fichaCliente'
// 31/12 · Sección «Notificaciones»: las cartas de Hacienda, la Seguridad Social y demás a este cliente.
import '@/modules/conta/notificaciones/fichaCliente'
