// tests/e2e/conta/crm/tareaMensajeEnChat.spec.ts
//
// TAUTO · El mensaje en el chat de la tarea (Julio, 19/12: «¿no debería estar el correo en la parte del chat? Se trata
// de que todo sea cómodo y fácil»), contra staging como la cuenta A, con la tarea «Creada sola» de la semilla
// seed_tauto_chat_staging (nace de un correo REENVIADO, inventado, de «Reenvío Inventado Cinco»):
//   · el chat EMPIEZA con el correo entero: de quién, el canal, el asunto, la fecha, el reenvío sin cortar (lo citado,
//     abierto) y el adjunto, que se guarda;
//   · a la izquierda, «Creada sola · Petición del cliente» en una línea, sin la cita ni el enlace;
//   · la caja abre en «Nota interna»; «Responder al cliente» pide confirmación con el destinatario a la vista y, al
//     confirmar, dice «Enviado a …»; si la base falla, el motivo en pantalla (regla 8);
//   · capturas a 1920×960, en claro y oscuro (la franja «NO ES PRODUCCIÓN», abajo: no tapa el título).
// (Revisión, 20/12) Además: Ctrl+Intro repetido o dos veces no envía, «Seguir escribiendo» tampoco; el envío lleva la
// ficha (p_registro); los borradores de la nota y de la respuesta van separados, y Editar una nota vuelve a «Nota
// interna»; una tarea de WhatsApp no ofrece «Responder al cliente»; con Gmail caído, «Solo se ve lo guardado»; y con
// dos conversaciones de correo en la ficha, la confirmación dice la de verdad (la base: conta_crm_respuesta_destino).
// NADA SALE A NADIE: Gmail (conta-crm-correo-gmail), el envío (conta_crm_contestar_correo) y lo que salió
// (conta_crm_mensaje_salida) se contestan en el navegador con datos inventados. La prueba no deja nada en staging: ni
// nota, ni respuesta, ni cambio en la tarea.
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

const TITULO = 'Preparar el modelo 303 del cuarto trimestre (Reenvío Inventado Cinco)'
const CLIENTE = 'reenvio.cinco@ejemplo.invalid'
const ASUNTO = 'Fwd: Documentación del IVA del cuarto trimestre'
const CAPTURAS = 'docs/conta/capturas/crm'
const ADJUNTO = 'Resumen-IVA-4T-inventado.pdf'
// La ficha de la semilla, en el carril de la e2e (los ids de la plantilla cambian por carril).
const FICHA = enCarril('c7a50000-0000-4000-8000-0000000000a1')
const CONV = enCarril('c7a50000-0000-4000-8000-000000000005')
const TITULO_WA = 'Mandar el borrador de la renta (Wasap Inventado Siete)'
const TITULO_SEIS = 'Pedir el certificado de retenciones (Dos Direcciones Inventadas Seis)'
const ORIGEN_SEIS = 'oficina.seis@ejemplo.invalid'
const DESTINO_SEIS = 'administracion.seis@ejemplo.invalid'

// El correo «entero» que contestaría Gmail: un reenvío largo, con el original dentro de .gmail_quote (lo que la
// Bandeja pliega tras «•••») y un PDF adjunto. Todo inventado.
const PARRAFOS = Array.from({ length: 6 }, (_, i) =>
  `<p>Punto ${i + 1}: las facturas emitidas del mes ${10 + (i % 3)} están en la carpeta compartida; las recibidas, en el anexo. Base, cuota y retenciones por separado.</p>`).join('')
const HTML = '<div dir="ltr">Hola, os reenvío lo que me ha mandado la gestoría anterior. ¿Me preparáis el 303?<br>Gracias.</div>'
  + '<div class="gmail_quote"><div class="gmail_attr">---------- Forwarded message ---------<br>De: Gestoría Inventada &lt;avisos@gestoria.ejemplo.invalid&gt;<br>'
  + 'Date: lun, 15 dic 2026 a las 18:02<br>Subject: Documentación del IVA del cuarto trimestre</div><br>'
  + `<p>Buenas tardes:</p><p>Os pasamos el resumen del cuarto trimestre para el modelo 303.</p>${PARRAFOS}`
  + '<p>Última línea del reenvío: queda pendiente el certificado de retenciones.</p></div>'
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64').replace(/\+/g, '-').replace(/\//g, '_')

async function simularGmail(page: Page) {
  await page.route('**/functions/v1/conta-crm-correo-gmail', async (route: Route) => {
    const cuerpo = route.request().postDataJSON() as { accion?: string }
    if (cuerpo.accion === 'leer') {
      return route.fulfill({ json: { ok: true, texto: '', correo: {
        html: HTML, texto: null, de: `Reenvío Inventado Cinco <${CLIENTE}>`, para: 'buzon.a1@ejemplo.invalid', cc: null,
        fecha: '2026-12-16T08:40:00Z', asunto: ASUNTO,
        adjuntos: [{ id: 'adj-1', nombre: ADJUNTO, tipo: 'application/pdf', tamano: 48213, enLinea: null }],
      } } })
    }
    if (cuerpo.accion === 'adjunto') return route.fulfill({ json: { ok: true, texto: '', datos: PDF } })
    return route.continue()
  })
}

async function capturar(page: Page, nombre: string) {
  // D3 · La franja de entorno es un sello que no se quita: solo durante la foto se oculta, para no tapar el título.
  const franja = page.getByRole('status', { includeHidden: true }).filter({ hasText: 'NO ES PRODUCCIÓN' })
  await franja.evaluateAll((els) => els.forEach((el) => { (el as HTMLElement).style.display = 'none' }))
  await page.screenshot({ path: `${CAPTURAS}/tarea-mensaje-chat-${nombre}-1920-claro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.screenshot({ path: `${CAPTURAS}/tarea-mensaje-chat-${nombre}-1920-oscuro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.removeAttribute('data-tema'))
  await franja.evaluateAll((els) => els.forEach((el) => { (el as HTMLElement).style.display = '' }))
}

/** El envío, que nunca llega a la base: `fallar` cuántas veces dice que no antes de aceptar. Lo que salió, inventado. */
async function simularEnvio(page: Page, fallar = 0) {
  const envios: Record<string, unknown>[] = []
  await page.route('**/rest/v1/rpc/conta_crm_contestar_correo', async (route) => {
    envios.push(route.request().postDataJSON() as Record<string, unknown>)
    if (envios.length <= fallar) {
      return route.fulfill({ status: 400, json: { code: 'P0002', message: 'Conecta primero tu correo al CRM (tu Gmail del despacho).', details: null, hint: null } })
    }
    return route.fulfill({ json: 'c7a50000-0000-4000-8000-0000000000ff' })
  })
  await page.route('**/rest/v1/rpc/conta_crm_mensaje_salida', (route) =>
    route.fulfill({ json: [{ contacto: CLIENTE, asunto: ASUNTO, en_hilo: true }] }))
  return envios
}

async function abrirTarea(page: Page, titulo: string) {
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.locator('.tl-titulo').filter({ hasText: titulo }).first().click()
  // TAR2: la ficha es una página a dos columnas (región «Tarea»), con la conversación siempre al lado.
  const panel = page.getByRole('region', { name: 'Tarea', exact: true })
  await expect(panel.getByRole('textbox', { name: 'Título de la tarea' })).toHaveValue(titulo)
  return panel
}

test('la tarea que nace de un correo lo enseña entero en su chat y deja contestar al cliente, con confirmación', async ({ page }) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: 1920, height: 960 })
  await simularGmail(page)
  // El envío: la primera vez falla (con su motivo), la segunda sale. Nunca llega a la base.
  const envios = await simularEnvio(page, 1)
  const panel = await abrirTarea(page, TITULO)

  // A la izquierda, una línea: la marca y los dos botones. Sin la cita ni «Ver mensaje».
  const sola = panel.getByRole('region', { name: 'Tarea creada sola' })
  await expect(sola).toContainText('Creada sola·Petición del cliente')
  await expect(sola.getByRole('button', { name: 'Cerrar: no era tarea' })).toBeVisible()
  await expect(sola.getByRole('combobox', { name: 'Reasignar a' })).toBeVisible()
  await expect(sola).not.toContainText('Ver mensaje')
  await expect(sola.locator('blockquote')).toHaveCount(0)

  // El chat empieza con el correo entero: de quién, canal, asunto, el reenvío hasta su última línea y el adjunto.
  const origen = panel.getByRole('article', { name: 'Mensaje del cliente que originó la tarea' })
  await expect(origen).toContainText('La tarea nace de este mensaje')
  await expect(origen).toContainText('Reenvío Inventado Cinco')
  await expect(origen).toContainText(CLIENTE)
  await expect(origen).toContainText('Correo')
  await expect(origen.getByRole('heading', { name: ASUNTO })).toBeVisible()
  // Al abrir, el chat está arriba: de quién y el asunto, a la vista sin desplazar.
  await expect(origen.getByText('La tarea nace de este mensaje')).toBeInViewport()
  const marco = origen.frameLocator('iframe[title="El correo"]')
  // D2 · El reenvío es largo: se corta a unos 480 px, y «Ver el correo entero» lo abre.
  await expect(origen.getByRole('button', { name: 'Ver el correo entero' })).toBeVisible({ timeout: 20_000 })
  await expect(origen.locator('.tmc-cuerpo')).toHaveAttribute('data-cortado', 'true')
  await capturar(page, 'correo-cortado')
  await origen.getByRole('button', { name: 'Ver el correo entero' }).click()
  await expect(origen.locator('.tmc-cuerpo')).toHaveAttribute('data-cortado', 'false')
  await expect(marco.getByText('Última línea del reenvío: queda pendiente el certificado de retenciones.')).toBeVisible({ timeout: 20_000 })
  await expect(marco.getByText('Forwarded message', { exact: false })).toBeVisible()
  await expect(origen.getByRole('group', { name: ADJUNTO })).toBeVisible()
  const bajada = page.waitForEvent('download')
  await origen.getByRole('button', { name: `Guardar ${ADJUNTO}`, exact: true }).click()
  expect((await bajada).suggestedFilename()).toBe(ADJUNTO)

  // La caja abre en «Nota interna».
  const notaTab = panel.getByRole('tab', { name: 'Nota interna' })
  const clienteTab = panel.getByRole('tab', { name: 'Responder al cliente' })
  await expect(notaTab).toHaveAttribute('aria-selected', 'true')
  await expect(clienteTab).toHaveAttribute('aria-selected', 'false')
  await expect(panel.getByRole('textbox', { name: 'Nota interna' })).toBeVisible()
  // El chat abre arriba (la cabecera del correo a la vista); el clic en el adjunto lo ha movido: se vuelve arriba.
  await origen.evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await capturar(page, 'correo')

  // Responder al cliente: confirmación con el destinatario y el asunto; nada sale sin ese clic.
  await clienteTab.click()
  const respuesta = panel.getByRole('textbox', { name: 'Respuesta al cliente' })
  await respuesta.fill('Hola: recibido, os preparamos el 303 esta semana y os lo pasamos para revisar.')
  const confirmar = panel.getByRole('alertdialog', { name: 'Confirmar el envío al cliente' })
  // (b) Ctrl+Intro abre la confirmación y deja el foco en «Seguir escribiendo»; otro Ctrl+Intro ahí no hace nada; en la
  // caja, uno mantenido (que se repite) tampoco. Nunca envía.
  const seguir = confirmar.getByRole('button', { name: 'Seguir escribiendo' })
  await respuesta.press('Control+Enter')
  await expect(confirmar).toBeVisible()
  await expect(seguir).toBeFocused()
  await page.keyboard.press('Control+Enter')
  await expect(confirmar).toBeVisible()
  await expect(seguir).toBeFocused()
  await respuesta.focus()
  await page.keyboard.down('Control'); await page.keyboard.down('Enter'); await page.keyboard.down('Enter')
  await page.keyboard.up('Enter'); await page.keyboard.up('Control')
  await expect(confirmar).toBeVisible()
  await expect(respuesta).toHaveValue('Hola: recibido, os preparamos el 303 esta semana y os lo pasamos para revisar.')
  await expect.poll(() => envios.length, { timeout: 1500 }).toBe(0)
  // (c) «Seguir escribiendo» cierra la confirmación sin enviar, y lo escrito sigue.
  await seguir.click()
  await expect(confirmar).toHaveCount(0)
  await expect(respuesta).toHaveValue(/os preparamos el 303/)
  await expect.poll(() => envios.length, { timeout: 1500 }).toBe(0)

  await panel.getByRole('button', { name: 'Revisar y enviar' }).click()
  await expect(confirmar).toContainText(`Se enviará a ${CLIENTE} en respuesta a «${ASUNTO}».`)
  // La foto, con la confirmación recién abierta (el foco en «Seguir escribiendo»), antes de mover el foco.
  await capturar(page, 'confirmar')
  // Enter sobre «Enviar a …» tampoco envía: solo el clic.
  await confirmar.getByRole('button', { name: `Enviar a ${CLIENTE}` }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => envios.length, { timeout: 1500 }).toBe(0)
  await expect(confirmar).toBeVisible()

  // Primera vez: la base dice que no, y el motivo se ve; lo escrito sigue en la caja.
  await confirmar.getByRole('button', { name: `Enviar a ${CLIENTE}` }).click()
  await expect(panel.getByRole('alert')).toContainText(new RegExp(`No se ha enviado a ${CLIENTE.replace(/\./g, '\\.')}: .*Conecta primero tu correo al CRM`))
  await expect(respuesta).toHaveValue(/os preparamos el 303/)

  // Segunda: sale, y la pantalla dice a quién. La caja vuelve a «Nota interna».
  await panel.getByRole('button', { name: 'Revisar y enviar' }).click()
  await confirmar.getByRole('button', { name: `Enviar a ${CLIENTE}` }).click()
  await expect(panel.locator('.cmt-hecho')).toContainText(`Enviado a ${CLIENTE} en respuesta a «${ASUNTO}», en el mismo hilo`)
  await expect(notaTab).toHaveAttribute('aria-selected', 'true')
  expect(envios).toHaveLength(2)
  // (f) El envío va a la ficha de la tarea, con la conversación que se confirmó (la de la semilla).
  expect(envios[1]).toMatchObject({ p_registro: FICHA, p_conversacion_esperada: CONV })
  expect(String(envios[1].p_texto)).toContain('os preparamos el 303 esta semana')
  await capturar(page, 'enviado')

  expect(errores).toEqual([])
})

test('los borradores de la nota y de la respuesta van separados, y Editar una nota vuelve a «Nota interna»', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1920, height: 960 })
  await simularGmail(page)
  const envios = await simularEnvio(page)
  // Una nota mía en el chat, inventada: se contesta en el navegador (la de verdad no se toca).
  await page.route('**/rest/v1/rpc/conta_crm_comentarios', async (route) => {
    const token = (route.request().headers().authorization ?? '').split('.')[1] ?? ''
    const yo = (JSON.parse(Buffer.from(token.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString() || '{}') as { sub?: string }).sub ?? null
    return route.fulfill({ json: [{
      id: 'c7a50000-0000-4000-8000-0000000000c1', tipo: 'mensaje', autor_id: yo, autor: 'Yo', texto: 'Nota vieja inventada',
      menciones: [], menciona_equipos: [], respuesta_a: null, reacciones: {}, datos: {}, editado_at: null, borrado_at: null,
      creado_at: '2026-12-18T09:00:00Z', archivos: [], objeto: 'tarea', objeto_id: enCarril('c7a50000-0000-4000-8000-000000000025'), leido_hasta: null,
    }] })
  })
  const panel = await abrirTarea(page, TITULO)
  const notaTab = panel.getByRole('tab', { name: 'Nota interna' })
  const clienteTab = panel.getByRole('tab', { name: 'Responder al cliente' })
  await panel.getByRole('textbox', { name: 'Nota interna' }).fill('Borrador de nota inventado')
  await clienteTab.click()
  const respuesta = panel.getByRole('textbox', { name: 'Respuesta al cliente' })
  await expect(respuesta).toHaveValue('')
  await respuesta.fill('Borrador de respuesta inventado')
  await notaTab.click()
  await expect(panel.getByRole('textbox', { name: 'Nota interna' })).toHaveValue('Borrador de nota inventado')
  await clienteTab.click()
  await expect(respuesta).toHaveValue('Borrador de respuesta inventado')
  // Editar la nota estando en «Responder al cliente»: vuelve a «Nota interna», con el texto de la nota.
  const nota = panel.locator('article.cmt-msg').filter({ hasText: 'Nota vieja inventada' }).first()
  await nota.hover()
  await nota.getByRole('button', { name: 'Editar' }).click()
  await expect(notaTab).toHaveAttribute('aria-selected', 'true')
  await expect(panel.getByRole('textbox', { name: 'Nota interna' })).toHaveValue('Nota vieja inventada')
  // Y la respuesta al cliente sigue en su borrador.
  await clienteTab.click()
  await expect(respuesta).toHaveValue('Borrador de respuesta inventado')
  expect(envios).toHaveLength(0)
})

test('una tarea que nace de un WhatsApp no ofrece «Responder al cliente»', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1920, height: 960 })
  const envios = await simularEnvio(page)
  const panel = await abrirTarea(page, TITULO_WA)
  const origen = panel.getByRole('article', { name: 'Mensaje del cliente que originó la tarea' })
  await expect(origen).toContainText('WhatsApp')
  await expect(origen).toContainText('el borrador de la renta')
  await expect(panel.getByRole('tab', { name: 'Responder al cliente' })).toHaveCount(0)
  // Sin modo cliente, la caja es la del chat de siempre: solo el equipo la lee.
  await expect(panel.getByRole('tab', { name: 'Nota interna' })).toHaveCount(0)
  await expect(panel.getByRole('textbox', { name: 'Mensaje' })).toBeVisible()
  expect(envios).toHaveLength(0)
})

test('con dos conversaciones de correo en la ficha, la confirmación dice el contacto de verdad; con Gmail caído, lo guardado', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1920, height: 960 })
  // (e) Gmail no contesta: se ve lo guardado y el motivo.
  await page.route('**/functions/v1/conta-crm-correo-gmail', (route) =>
    route.fulfill({ json: { ok: false, texto: 'Gmail no contesta ahora mismo (inventado).' } }))
  const envios = await simularEnvio(page)
  const panel = await abrirTarea(page, TITULO_SEIS)
  const origen = panel.getByRole('article', { name: 'Mensaje del cliente que originó la tarea' })
  await expect(origen).toContainText(ORIGEN_SEIS)
  await expect(origen.getByRole('note')).toContainText('Solo se ve lo guardado (el principio): Gmail no contesta ahora mismo (inventado).')
  await expect(origen).toContainText('el certificado de retenciones')
  // (g) La respuesta sale por la conversación más reciente de la ficha (otro contacto), y la pantalla lo dice.
  await panel.getByRole('tab', { name: 'Responder al cliente' }).click()
  await panel.getByRole('textbox', { name: 'Respuesta al cliente' }).fill('Hola: lo pedimos hoy (inventado).')
  await panel.getByRole('button', { name: 'Revisar y enviar' }).click()
  const confirmar = panel.getByRole('alertdialog', { name: 'Confirmar el envío al cliente' })
  await expect(confirmar).toContainText(`Se enviará a ${DESTINO_SEIS} en respuesta a «Re: Cuota de enero».`)
  await expect(confirmar.getByRole('note')).toHaveText(`Sale a ${DESTINO_SEIS}, no a ${ORIGEN_SEIS}: es la conversación más reciente de la ficha.`)
  await expect(confirmar.getByRole('button', { name: `Enviar a ${DESTINO_SEIS}` })).toBeVisible()
  await confirmar.getByRole('button', { name: 'Seguir escribiendo' }).click()
  expect(envios).toHaveLength(0)
})

test('si la conversación la lleva otra persona, «Responder al cliente» sale desactivada y con el motivo, antes de escribir', async ({ page }) => {
  test.setTimeout(60_000)
  await page.setViewportSize({ width: 1920, height: 960 })
  await simularGmail(page)
  const envios = await simularEnvio(page)
  // La base diría «puedes: no» (el reparto): se contesta en el navegador, con la conversación de la semilla.
  await page.route('**/rest/v1/rpc/conta_crm_respuesta_destino', (route) =>
    route.fulfill({ json: [{ conversacion_id: CONV, contacto: CLIENTE, asunto: ASUNTO, en_hilo: true, puedes: false }] }))
  const panel = await abrirTarea(page, TITULO)
  const motivo = `La conversación con ${CLIENTE} la lleva otra persona y tu rol no te deja escribir en ella. Pide que te la pasen.`
  const clienteTab = panel.getByRole('tab', { name: 'Responder al cliente' })
  await expect(clienteTab).toBeDisabled()
  await expect(clienteTab).toHaveAttribute('title', motivo)
  await expect(panel.locator('.cmt-modos-ayuda')).toHaveText(motivo)
  await expect(panel.getByRole('tab', { name: 'Nota interna' })).toHaveAttribute('aria-selected', 'true')
  expect(envios).toHaveLength(0)
})
