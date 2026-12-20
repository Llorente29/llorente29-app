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
//   · capturas a 1920×960, en claro y oscuro.
// NADA SALE A NADIE: Gmail (conta-crm-correo-gmail) y el envío (conta_crm_mandar_mensaje) se contestan en el navegador
// con datos inventados. La prueba no deja nada en staging: ni nota, ni respuesta, ni cambio en la tarea.
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

const TITULO = 'Preparar el modelo 303 del cuarto trimestre (Reenvío Inventado Cinco)'
const CLIENTE = 'reenvio.cinco@ejemplo.invalid'
const ASUNTO = 'Fwd: Documentación del IVA del cuarto trimestre'
const CAPTURAS = 'docs/conta/capturas/crm'
const ADJUNTO = 'Resumen-IVA-4T-inventado.pdf'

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
  await page.screenshot({ path: `${CAPTURAS}/tarea-mensaje-chat-${nombre}-1920-claro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.setAttribute('data-tema', 'oscuro'))
  await page.screenshot({ path: `${CAPTURAS}/tarea-mensaje-chat-${nombre}-1920-oscuro.png` })
  await page.locator('.crm-piel').first().evaluate((el) => el.removeAttribute('data-tema'))
}

test('la tarea que nace de un correo lo enseña entero en su chat y deja contestar al cliente, con confirmación', async ({ page }) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.setViewportSize({ width: 1920, height: 960 })
  await simularGmail(page)
  // El envío: la primera vez falla (con su motivo), la segunda sale. Nunca llega a la base.
  const envios: Record<string, unknown>[] = []
  await page.route('**/rest/v1/rpc/conta_crm_mandar_mensaje', async (route) => {
    envios.push(route.request().postDataJSON() as Record<string, unknown>)
    if (envios.length === 1) {
      return route.fulfill({ status: 400, json: { code: 'P0002', message: 'Conecta primero tu correo al CRM (tu Gmail del despacho).', details: null, hint: null } })
    }
    return route.fulfill({ json: 'c7a50000-0000-4000-8000-0000000000ff' })
  })

  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.locator('.tar-fila-cuerpo').filter({ hasText: TITULO }).first().click()
  const panel = page.getByRole('dialog', { name: 'Tarea' })
  await expect(panel.getByRole('textbox', { name: 'Título de la tarea' })).toHaveValue(TITULO)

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
  await panel.getByRole('button', { name: 'Revisar y enviar' }).click()
  const confirmar = panel.getByRole('alertdialog', { name: 'Confirmar el envío al cliente' })
  await expect(confirmar).toContainText(`Se enviará a ${CLIENTE} en respuesta a «${ASUNTO}».`)
  expect(envios).toHaveLength(0)
  await capturar(page, 'confirmar')

  // Primera vez: la base dice que no, y el motivo se ve; lo escrito sigue en la caja.
  await confirmar.getByRole('button', { name: `Enviar a ${CLIENTE}` }).click()
  await expect(panel.getByRole('alert')).toContainText(new RegExp(`No se ha enviado a ${CLIENTE.replace(/\./g, '\\.')}: .*Conecta primero tu correo al CRM`))
  await expect(respuesta).toHaveValue(/os preparamos el 303/)

  // Segunda: sale, y la pantalla dice a quién. La caja vuelve a «Nota interna».
  await panel.getByRole('button', { name: 'Revisar y enviar' }).click()
  await confirmar.getByRole('button', { name: `Enviar a ${CLIENTE}` }).click()
  await expect(panel.getByRole('status')).toContainText(`Enviado a ${CLIENTE} en respuesta a «${ASUNTO}»`)
  await expect(notaTab).toHaveAttribute('aria-selected', 'true')
  expect(envios).toHaveLength(2)
  expect(envios[1]).toMatchObject({ p_canal: 'correo', p_plantilla: null })
  expect(String(envios[1].p_texto)).toContain('os preparamos el 303 esta semana')
  await capturar(page, 'enviado')

  expect(errores).toEqual([])
})
