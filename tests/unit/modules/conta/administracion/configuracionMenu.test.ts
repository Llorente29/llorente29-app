// Administración › Configuración con el menú a la izquierda (maqueta E6, estado 1; Julio, 07/12 23:50) · primera parte,
// «Datos e imagen del despacho». Lo puro de ./despacho.ts (el menú, los datos, la regla del logotipo, los colores del
// logotipo) y que la pantalla, la migración y su vuelta atrás digan lo que tienen que decir.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: null, isSupabaseEnabled: false }))

const {
  APARTADOS, MENU, aLaBase, administradorDe, apartadoQueSeAbre, coloresDeLaImagen, datosDeLaFila, elegirLogo, hayCambios,
  inicialDeLaFila, lineaDelListado, motivoLogoNoValido, porQueNoSeGuarda, presentadorDeLaFila, rutaDeUrl,
} = await import('@/modules/conta/administracion/despacho')

const leer = (p: string) => readFileSync(resolve(__dirname, '../../../../..', p), 'utf8')
const pantalla = leer('src/modules/conta/administracion/ConfiguracionDespacho.tsx')
const servicio = leer('src/modules/conta/administracion/despacho.ts')
const estilo = leer('src/modules/conta/administracion/configuracion.css')
const mapa = leer('src/modules/conta/mapa/pantallas.ts')
const sql = leer('supabase/migrations/20261215T0100_a_configuracion_despacho.sql')
const vuelta = leer('supabase/vuelta-atras/20261215T0100_a_configuracion_despacho.down.sql')
const qbo = leer('supabase/migrations/20261215T0101_a_qbo_empresa_del_despacho.sql')
const qboVuelta = leer('supabase/vuelta-atras/20261215T0101_a_qbo_empresa_del_despacho.down.sql')
const tanda = leer('supabase/produccion/tandas/sumied/conta-a-configuracion-menu/aplicar.txt')
const tandaVuelta = leer('supabase/produccion/tandas/sumied/conta-a-configuracion-menu/vuelta-atras.txt')

const base = () => datosDeLaFila({ name: 'Asesoría Ejemplo', despacho_direccion: 'ejemplo' })

describe('el menú de la izquierda, el de la maqueta', () => {
  it('tres grupos y sus apartados, en el orden de la maqueta', () => {
    expect(MENU.map((g) => g.nombre)).toEqual(['Despacho', 'Mi usuario', 'Puesta en marcha'])
    expect(MENU.map((g) => g.apartados.map((a) => a.nombre))).toEqual([
      ['Datos e imagen', 'Certificados digitales', 'Modelos y depósito', 'Lo que se contabiliza solo', 'Valores para las empresas', 'Agenda'],
      ['Correo y firma', 'Avisos', 'Pantalla y favoritos', 'Conexión con tu IA'],
      ['Asistente'],
    ])
  })
  it('funcionan «Datos e imagen», «Modelos y depósito» (lo de la ventana de antes) y «Conexión con tu IA» (IAN1); lo demás, apagado', () => {
    expect(APARTADOS.filter((a) => a.listo).map((a) => a.id)).toEqual(['datos', 'modelos', 'ia'])
  })
  it('se abre «Datos e imagen»; uno apagado o que no existe, también', () => {
    expect(apartadoQueSeAbre(null)).toBe('datos')
    expect(apartadoQueSeAbre('modelos')).toBe('modelos')
    expect(apartadoQueSeAbre('certificados')).toBe('datos')
    expect(apartadoQueSeAbre('otra')).toBe('datos')
  })
})

describe('los datos del despacho', () => {
  it('de la fila de accounts, sin inventar: vacío lo que falta y lo de fábrica en las casillas (fecha y hora sí)', () => {
    const d = datosDeLaFila(null)
    expect(d).toMatchObject({ nombre: '', razonSocial: '', nif: '', correo: '', telefono: '', direccion: '', empresaId: null, colorPrincipal: '', colorAcento: '', pie: '' })
    expect([d.listadoFecha, d.listadoHora, d.listadoUsuario, d.listadoFilasAlternas]).toEqual([true, true, false, false])
    const e = datosDeLaFila({ name: ' Asesoría ', legal_name: 'ASESORÍA S.L.', cif: 'B00000000', contacto_email: 'a@b.es', contacto_telefono: '910000000', billing_email: 'cobro@b.es', billing_phone: '600000000',
      despacho_direccion: 'ase', despacho_empresa_id: 'e1', despacho_color_principal: '#0B4F7C', despacho_color_acento: 'rojo', despacho_pie: 'Pie',
      despacho_listado_fecha: false, despacho_listado_hora: true, despacho_listado_usuario: true, despacho_listado_filas_alternas: true })
    expect(e).toEqual({ nombre: 'Asesoría', razonSocial: 'ASESORÍA S.L.', nif: 'B00000000', correo: 'a@b.es', telefono: '910000000', direccion: 'ase', empresaId: 'e1',
      colorPrincipal: '#0b4f7c', colorAcento: '', pie: 'Pie', listadoFecha: false, listadoHora: true, listadoUsuario: true, listadoFilasAlternas: true })
  })
  it('el correo y el teléfono de contacto, aparte de los de cobro: vacíos, se proponen los de cobro (Julio, 08/12)', () => {
    const vacio = inicialDeLaFila({ name: 'X', billing_email: 'cobro@b.es', billing_phone: '600000000' })
    expect([vacio.datos.correo, vacio.datos.telefono]).toEqual(['cobro@b.es', '600000000'])
    expect(vacio.propuestos).toEqual({ correo: true, telefono: true })
    expect(datosDeLaFila({ name: 'X', billing_email: 'cobro@b.es' }).correo).toBe('')
    const suyo = inicialDeLaFila({ name: 'X', contacto_email: 'hola@b.es', billing_email: 'cobro@b.es' })
    expect(suyo.datos.correo).toBe('hola@b.es')
    expect(suyo.propuestos).toEqual({ correo: false, telefono: false })
    // Guardar los manda como correo y teléfono (la base los pone en contacto_*), y la base no toca los de cobro.
    expect(aLaBase(vacio.datos)).toMatchObject({ correo: 'cobro@b.es', telefono: '600000000' })
    expect(sql).toMatch(/contacto_email = v_correo, contacto_telefono = v_tel/)
    const funcion = sql.slice(sql.indexOf('create or replace function public.conta_despacho_datos_poner'), sql.indexOf('create or replace function public.conta_despacho_logo_poner'))
    expect(funcion).not.toMatch(/billing_email\s*=|billing_phone\s*=/)
  })
  it('el presentador del depósito: los datos de la cuenta, como antes', () => {
    expect(presentadorDeLaFila({ cif: 'B00000000', legal_name: 'EJEMPLO S.L.', billing_phone: '600000000', contacto_telefono: '910000000', billing_email: 'a@b.es',
      billing_address: { street: 'Calle 1', postalCode: '28000', city: 'Madrid', province: 'Madrid' } }))
      .toEqual({ nif: 'B00000000', nombre: 'EJEMPLO S.L.', domicilio: 'Calle 1', codigoPostal: '28000', poblacion: 'Madrid', provincia: 'Madrid', telefono: '910000000', correo: 'a@b.es' })
    expect(Object.values(presentadorDeLaFila(null)).every((v) => v === null)).toBe(true)
  })
  it('el administrador: el primero por número con rol de administrador y sin baja', () => {
    const U = (numero: number, nombre: string, rol: string, baja_el: string | null = null, apellidos: string | null = null) => ({ numero, nombre, apellidos, rol, baja_el })
    expect(administradorDe([U(3, 'LUIS', 'admin'), U(1, 'ANA', 'admin', '2026-01-01'), U(2, 'EVA', 'worker')])).toBe('LUIS')
    expect(administradorDe([U(1, 'ROSA', 'admin', null, 'GIL')])).toBe('ROSA GIL')
    expect(administradorDe([U(1, 'ANA', 'worker')])).toBeNull()
  })
  it('por qué no se guarda: las mismas frases que la base', () => {
    expect(porQueNoSeGuarda(base())).toBeNull()
    expect(porQueNoSeGuarda({ ...base(), nombre: '  ' })).toBe('Falta el nombre comercial del despacho.')
    expect(porQueNoSeGuarda({ ...base(), nif: 'B-0000 0000' })).toBeNull()
    expect(porQueNoSeGuarda({ ...base(), nif: 'B1234' })).toMatch(/^El NIF tiene 9/)
    expect(porQueNoSeGuarda({ ...base(), correo: 'no-es-correo' })).toMatch(/correo/)
    expect(porQueNoSeGuarda({ ...base(), telefono: '91 abc' })).toMatch(/teléfono/)
    expect(porQueNoSeGuarda({ ...base(), colorPrincipal: 'azul' })).toMatch(/colores/)
    expect(porQueNoSeGuarda({ ...base(), pie: 'x'.repeat(201) })).toMatch(/pie/)
    for (const frase of ['Falta el nombre comercial del despacho.', 'El NIF tiene 9 letras o cifras', 'El correo de contacto no está bien escrito.', 'Los colores van como #0b4f7c.', 'El texto al pie no puede pasar de 200 letras.'])
      expect(sql, frase).toContain(frase)
  })
  it('lo que se manda a la base: todo, con los colores vacíos como nulos', () => {
    expect(aLaBase({ ...base(), empresaId: 'e1', colorPrincipal: '#112233' })).toEqual({
      nombre: 'Asesoría Ejemplo', razon_social: '', nif: '', correo: '', telefono: '', empresa: 'e1', color_principal: '#112233', color_acento: null, pie: '',
      listado_fecha: true, listado_hora: true, listado_usuario: false, listado_filas_alternas: false,
    })
  })
  it('hay cambios si cambia cualquier cosa, también una casilla o la dirección', () => {
    expect(hayCambios(base(), base())).toBe(false)
    expect(hayCambios(base(), { ...base(), listadoUsuario: true })).toBe(true)
    expect(hayCambios(base(), { ...base(), direccion: 'otra' })).toBe(true)
  })
  it('la línea del listado, según las casillas', () => {
    expect(lineaDelListado({ listadoFecha: true, listadoHora: true, listadoUsuario: true })).toBe('Fecha y hora · usuario · página 1 de 3')
    expect(lineaDelListado({ listadoFecha: true, listadoHora: false, listadoUsuario: false })).toBe('Fecha · página 1 de 3')
    expect(lineaDelListado({ listadoFecha: false, listadoHora: false, listadoUsuario: true })).toBe('Usuario · página 1 de 3')
    expect(lineaDelListado({ listadoFecha: false, listadoHora: false, listadoUsuario: false })).toBe('Página 1 de 3')
  })
})

describe('el logotipo del despacho', () => {
  it('la regla: el del despacho; si falta, el de su empresa; si no, ninguno', () => {
    expect(elegirLogo('https://x/a.png', 'c/e/1.png')).toEqual({ origen: 'despacho', url: 'https://x/a.png', ruta: null })
    expect(elegirLogo(null, 'c/e/1.png')).toEqual({ origen: 'empresa', url: null, ruta: 'c/e/1.png' })
    expect(elegirLogo('  ', null)).toEqual({ origen: null, url: null, ruta: null })
  })
  it('logoDelDespacho lee accounts.logo_url y, si falta, el logo de la empresa del despacho (firmado)', () => {
    const f = servicio.slice(servicio.indexOf('export async function logoDelDespacho'), servicio.indexOf('/** Lo que no deja subir'))
    expect(f).toMatch(/tabla\('accounts'\)\.select\(COLUMNAS\)/)
    expect(f).toMatch(/f\.despacho_empresa_id/)
    expect(f).toMatch(/select\('logo_path'\)/)
    expect(f).toMatch(/urlDelLogo\(/)
  })
  it('se sube al bucket account-logos, en la carpeta de la cuenta, y se apunta con su función (no escribiendo accounts)', () => {
    expect(servicio).toMatch(/BUCKET_DESPACHO = 'account-logos'/)
    expect(servicio).toMatch(/`\$\{cuenta\}\/despacho-\$\{huella\}\.\$\{ext\}`/)
    expect(servicio).toMatch(/rpc\('conta_despacho_logo_poner'/)
    expect(servicio + pantalla).not.toMatch(/\.update\(|\.insert\(|\.upsert\(/)
    expect(rutaDeUrl('https://x.supabase.co/storage/v1/object/public/account-logos/c1/despacho-ab.png')).toBe('c1/despacho-ab.png')
    expect(rutaDeUrl('https://otra/x.png')).toBeNull()
  })
  it('PNG, JPG o WebP de hasta 1 MB', () => {
    expect(motivoLogoNoValido({ type: 'image/png', size: 1000 })).toBeNull()
    expect(motivoLogoNoValido({ type: 'image/svg+xml', size: 1000 })).toMatch(/PNG, JPG o WebP/)
    expect(motivoLogoNoValido({ type: 'image/jpeg', size: 2 * 1024 * 1024 })).toMatch(/hasta 1 MB/)
  })
})

describe('«Sacar del logotipo»: los dos colores', () => {
  const pixeles = (...grupos: [number, [number, number, number, number]][]) => {
    const out: number[] = []
    for (const [n, c] of grupos) for (let i = 0; i < n; i++) out.push(...c)
    return Uint8ClampedArray.from(out)
  }
  it('sin el fondo blanco ni el transparente: los dos colores más grandes', () => {
    const r = coloresDeLaImagen(pixeles([500, [255, 255, 255, 255]], [300, [0, 0, 0, 0]], [120, [0, 130, 138, 255]], [60, [230, 120, 20, 255]]))
    expect(r).toEqual({ principal: '#00828a', acento: '#e67814' })
  })
  it('con color y negro, el color va delante aunque haya más negro (el texto)', () => {
    const r = coloresDeLaImagen(pixeles([200, [20, 20, 20, 255]], [100, [11, 79, 124, 255]]))
    expect(r?.principal).toBe('#0b4f7c')
    expect(r?.acento).toBe('#141414')
  })
  it('un solo color: el principal, sin segundo; todo blanco o transparente: nada', () => {
    expect(coloresDeLaImagen(pixeles([50, [11, 79, 124, 255]], [10, [255, 255, 255, 255]]))).toEqual({ principal: '#0b4f7c', acento: null })
    expect(coloresDeLaImagen(pixeles([50, [255, 255, 255, 255]], [10, [9, 9, 9, 0]]))).toBeNull()
  })
})

describe('la pantalla: fiel a la maqueta E6', () => {
  it('la ventana se llama «Configuración» y ocupa la zona de trabajo (no pide el tamaño fijo de la de ERP10)', () => {
    expect(mapa).toMatch(/pestanaTrabajo: 'Configuración',/)
    expect(pantalla).not.toMatch(/tamano\?\.\(/)
    expect(pantalla).toMatch(/useEstadoDeVentana\(/)
  })
  it('la barra: guardar (F2) y deshacer (Esc); abajo, las teclas y dónde se está', () => {
    expect(pantalla).toMatch(/etiqueta="Guardar" tecla="F2"/)
    expect(pantalla).toMatch(/tecla="Esc"/)
    expect(pantalla).toMatch(/derecha=\{`Administración › Configuración · \$\{grupo\}`\}/)
  })
  it('los apartados que aún no están: en el menú, apagados con «Aún no está en Sumied»', () => {
    expect(pantalla).toMatch(/disabled=\{!a\.listo\} data-apagado=\{a\.listo \? undefined : 'si'\} title=\{a\.listo \? undefined : AUN_NO\}/)
    expect(estilo).toMatch(/\.acg \[data-apagado='si'\] \{ opacity: \.38; \}/)
  })
  it('«Datos e imagen»: los campos, la empresa del despacho, el logotipo, los colores, el pie, la vista previa y las cuatro casillas', () => {
    for (const r of ['Nombre comercial', 'Razón social', 'NIF', 'Dirección de Sumied', 'Correo de contacto', 'Teléfono', 'Texto al pie'])
      expect(pantalla).toContain(`rotulo="${r}"`)
    for (const t of ['Empresa del despacho en Sumied', 'Sacar del logotipo', 'Balance de sumas y saldos · EMPRESA DE EJEMPLO S.L.', 'Fecha en los listados', 'Filas alternas («papel pijama»)'])
      expect(pantalla).toContain(t)
    expect(pantalla).toMatch(/unidad="\.sumied\.com"/)
  })
  it('las medidas de la maqueta: menú de 210 px, tarjetas con radio de 8 px, logotipo de 150 × 72, colores de 22 px', () => {
    expect(estilo).toMatch(/grid-template-columns: 210px minmax\(0, 1fr\)/)
    expect(estilo).toMatch(/\.acg-tarjeta \{[^}]*border-radius: 8px/)
    expect(estilo).toMatch(/\.acg-logo \{ width: 150px; height: 72px;/)
    expect(estilo).toMatch(/\.acg-color \{[^}]*width: 22px; height: 22px;/)
  })
  it('guarda con sus dos funciones (los datos y la dirección de siempre), y nada más', () => {
    expect(servicio).toMatch(/rpc<\{ texto\?: string \}>\('conta_despacho_datos_poner'/)
    expect(servicio).toMatch(/rpc<\{ texto\?: string \}>\('conta_despacho_direccion_poner'/)
    expect(pantalla).not.toMatch(/rpc[<(]/)
  })
})

describe('la migración: solo añade', () => {
  it('diez columnas nulas o con valor por defecto (sus restricciones, con la columna) y dos funciones nuevas; fuera de las funciones, sin update, delete ni drop', () => {
    expect(sql.match(/add column if not exists/g)?.length).toBe(10)
    const fuera = sql.replace(/--[^\n]*/g, '').replace(/\$\$[\s\S]*?\$\$/g, '')
    expect(fuera).not.toMatch(/^\s*(update|delete|drop|truncate)\b/im)
    expect(fuera).toMatch(/add column if not exists despacho_listado_fecha boolean not null default true/)
    expect(sql).toMatch(/create or replace function public\.conta_despacho_datos_poner\(p_account uuid, p_datos jsonb\)/)
    expect(sql).toMatch(/create or replace function public\.conta_despacho_logo_poner\(p_account uuid, p_url text\)/)
  })
  it('las dos funciones, solo para el administrador del despacho, sin anon', () => {
    expect(sql.match(/if not public\.current_user_es_admin_de\(p_account\) then/g)?.length).toBe(2)
    expect(sql.match(/from public, anon;/g)?.length).toBe(2)
    expect(sql).toMatch(/'\/storage\/v1\/object\/public\/account-logos\/' \|\| p_account::text \|\| '\/'/)
  })
  it('la vuelta atrás quita lo que añade', () => {
    for (const c of ['contacto_email', 'contacto_telefono', 'despacho_empresa_id', 'despacho_color_principal', 'despacho_color_acento', 'despacho_pie', 'despacho_listado_fecha', 'despacho_listado_hora', 'despacho_listado_usuario', 'despacho_listado_filas_alternas'])
      expect(vuelta).toContain(`drop column if exists ${c};`)
    expect(vuelta).toMatch(/drop function if exists public\.conta_despacho_datos_poner\(uuid, jsonb\)/)
    expect(vuelta).toMatch(/drop function if exists public\.conta_despacho_logo_poner\(uuid, text\)/)
  })
})

describe('la 0101: la empresa del despacho de «Asesoría QBO» (Julio, 08/12)', () => {
  it('QBO INTEGRITY S.L., solo si sigue vacía y si la empresa es de la cuenta y se llama así', () => {
    expect(qbo).toMatch(/set despacho_empresa_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'/)
    expect(qbo).toMatch(/where a\.id = 'f4e8032d-510a-4e57-914c-4b67732d8655'/)
    expect(qbo).toMatch(/and a\.despacho_empresa_id is null/)
    expect(qbo).toMatch(/c\.account_id = a\.id and c\.legal_name = 'QBO INTEGRITY S\.L\.'/)
  })
  it('su vuelta atrás la vacía solo si sigue siendo la suya, y va antes que la de la 0100', () => {
    expect(qboVuelta).toMatch(/and despacho_empresa_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'/)
    expect(tanda.indexOf('20261215T0100')).toBeLessThan(tanda.indexOf('20261215T0101'))
    expect(tandaVuelta.indexOf('20261215T0101')).toBeLessThan(tandaVuelta.indexOf('20261215T0100_a_configuracion_despacho.down'))
  })
})
