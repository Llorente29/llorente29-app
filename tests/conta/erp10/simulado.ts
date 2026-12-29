// tests/conta/erp10/simulado.ts — X10 · Un ERP10 simulado (un fetch), con lo medido el 19/11:
//   · POST /token solo en formulario; en JSON, 400 invalid_clientId;
//   · claves que no son: 400 invalid_grant;
//   · sin cod_empresa el token sale, y cada lectura da 500 «Error al comprobar … empresa …»;
//   · GET /api/parametros: la Empresa abierta, con su CIF;
//   · GET /api/apuntes paginado ($top, $skip por página) con ResultadosTotales.
// X12 (con lo medido en QBO Integrity el 20/11, X11):
//   · GET /api/subcuentas paginado (las fichas, si las tiene; si no, solo el código);
//   · /api/clientes y /api/proveedores: 400 «endpoint de Estimaciones/Autónomos» (en una sociedad);
//   · pasarse del final devuelve la primera página otra vez, sin avisar (como Diez).
// Todo inventado (T11): NIF de ceros, códigos 101…, importes redondos.

/** X10b · Los nombres de tipo que da ERP10 en su resumen (los del 19/11). */
export const NOMBRES_DE_TIPO: Record<number, string> = { 1: 'Por factura', 2: 'DiezBank', 3: 'Traspasos de nóminas' }

export type EmpresaSimulada = {
  cif: string
  apuntes: { Serie: string; Documento: number; TipoAsiento: number; Fecha: number; Descripcion?: string; Detalles: { Cuenta: string; Debe: number; Haber: number; Descripcion?: string }[] }[]
  /** X12 · Las fichas de las subcuentas (Codigo, Descripcion, NIF…), para el listado. */
  fichas?: Record<string, unknown>[]
  /** X10b · Lo que se escribe: las subcuentas que tiene, las facturas y los PDF subidos. */
  subcuentas?: string[]
  facturas?: Record<string, unknown>[]
  /** ESP5 · Guarda las rectificativas sin decir que lo son (para probar que se lee de vuelta). */
  pierdeRectificativa?: boolean
  /** ESP7 · Para probar la lectura de vuelta de un abono: ERP10 guarda su cuota en positivo. */
  abonoEnPositivo?: boolean
  pdfs?: { Ejercicio: string; Serie: string; Documento: number; NombreArchivo: string; bytes: number }[]
  /** Para probar que no se sube: el upload contesta 500 «container does not exist», como Diez. */
  sinAlmacen?: boolean
  /** X10d · El alta de un asiento cuya descripción lleve esto falla con un 500. */
  fallaAsiento?: string
  /** X10f · El alta de una factura cuyo número lleve esto falla con un 500. */
  fallaFactura?: string
  /** X10e · La cuenta de IVA repercutido que pone ERP10 en el asiento de una emitida (la que tiene configurada). */
  ivaRepercutido?: string
  /** X38 · Las series de la empresa (GET /api/series). Sin esto, /api/series da 404 (como si no se pudiera leer). */
  series?: string[]
  /** X38 · Para probar que la API no deja elegir la serie: ERP10 guarda toda factura en esta. */
  ignoraSerie?: string
  /** X38 · La cuenta de la retención que pone ERP10 en el asiento de una emitida (la de su tipo). */
  retencionCuenta?: string
  /** FRC1 · ERP10 no pone la retención en el asiento de una recibida (la deja en el proveedor), o no da ningún asiento por su número. */
  sinRetencionEnElAsiento?: boolean
  sinAsientoPorNumero?: boolean
  /** FRC2 · ERP10 no deja corregir un asiento, o al corregirlo estropea el IVA de la factura. */
  noCorrige?: boolean
  /** FEC1 · Contesta que sí al corregir, pero deja la fecha que tenía. */
  noCambiaLaFecha?: boolean
  corregirCambiaElIva?: boolean
  /** X38 · El nombre de la empresa que da /api/parametros. */
  nombre?: string
}

export function erp10Simulado(o: { empresas: Record<string, EmpresaSimulada>; claves?: { client_id: string; password: string } }) {
  const claves = o.claves ?? { client_id: 'cliente-inventado', password: 'codigo-inventado' }
  const tokens = new Map<string, string | null>() // token → cod_empresa (null: sin empresa)
  const vistas: { metodo: string; ruta: string; cuerpo: string | null; tipo: string | null }[] = []
  /** Una página como ERP10: 200 como mucho; $skip cuenta páginas; pasado el final, la primera otra vez. */
  const pagina = (filas: unknown[], u: URL) => {
    const top = Math.min(200, Number(u.searchParams.get('$top') ?? 200)), pag = Number(u.searchParams.get('$skip') ?? 0)
    const d = filas.slice(pag * top, pag * top + top)
    return { Datos: d.length ? d : filas.slice(0, top), ResultadosTotales: filas.length, ElementosPorPagina: top, PaginaActual: pag + 1 }
  }
  const r = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const f = (async (url: string | URL, init?: RequestInit) => {
    const u = new URL(String(url))
    const metodo = init?.method ?? 'GET'
    const cab = (init?.headers ?? {}) as Record<string, string>
    vistas.push({ metodo, ruta: u.pathname + u.search, cuerpo: (init?.body as string) ?? null, tipo: cab['content-type'] ?? null })
    if (u.pathname === '/token') {
      if (cab['content-type'] !== 'application/x-www-form-urlencoded') return r(400, { error: 'invalid_clientId' })
      const p = new URLSearchParams(String(init?.body ?? ''))
      if (p.get('client_id') !== claves.client_id) return r(400, { error: 'invalid_clientId' })
      if (p.get('password') !== claves.password) return r(400, { error: 'invalid_grant', error_description: 'El usuario o la contraseña no son correctos.' })
      const t = `tok-${tokens.size + 1}`
      tokens.set(t, p.get('cod_empresa') || null)
      return r(200, { access_token: t, token_type: 'bearer', expires_in: 1209599, UserName: 'usuario-inventado' })
    }
    const tok = String(cab.authorization ?? '').replace(/^Bearer /, '')
    if (!tokens.has(tok)) return r(401, { Message: 'Authorization has been denied for this request.' })
    const cod = tokens.get(tok)
    if (!cod) return r(500, { Message: 'Error al comprobar si la empresa tiene Contabilidad Estandard/Sociedades' })
    const e = o.empresas[cod]
    if (!e) return r(500, { Message: 'Error al comprobar si la empresa tiene Contabilidad Estandard/Sociedades' })
    if (u.pathname === '/api/parametros') return r(200, { NombreFiscal: e.nombre ?? 'EMPRESA INVENTADA', CIF: e.cif, TipoContabilidad: 1, DigitosPlanContable: 8 })
    // X38 · Las series de la empresa, paginadas; y una factura con su asiento, por su número de asiento.
    if (u.pathname === '/api/series' && metodo === 'GET') {
      if (!e.series) return r(404, { Message: 'No encontrado' })
      return r(200, pagina(e.series.map((Codigo) => ({ Codigo, Descripcion: `Serie ${Codigo}` })), u))
    }
    const porAsiento = /^\/api\/(facturas\/factura|apuntes\/asiento)\/(\d{4})\/([^/]+)\/(\d+)$/.exec(u.pathname)
    if (porAsiento?.[1] === 'apuntes/asiento' && e.sinAsientoPorNumero) return r(404, { Message: 'No encontrado (inventado)' })
    if (porAsiento && metodo === 'GET') {
      const [, que, , serie, doc] = porAsiento
      const x = que === 'facturas/factura'
        ? (e.facturas ?? []).find((f) => String(f.Serie) === decodeURIComponent(serie) && Number(f.Documento) === Number(doc))
        : e.apuntes.find((a) => a.Serie === decodeURIComponent(serie) && a.Documento === Number(doc))
      return x ? r(200, x) : r(404, { Message: 'No encontrado' })
    }
    if (u.pathname === '/api/apuntes') {
      const m = /Fecha ge (\d+) and Fecha le (\d+)/.exec(u.searchParams.get('$filter') ?? '')
      const filas = e.apuntes.filter((a) => !m || (a.Fecha >= Number(m[1]) && a.Fecha <= Number(m[2])))
      const top = Number(u.searchParams.get('$top') ?? 200), pag = Number(u.searchParams.get('$skip') ?? 0)
      if (filas.length && pag * top >= filas.length) return r(200, pagina(filas, u))
      return r(200, { Datos: filas.slice(pag * top, pag * top + top), ResultadosTotales: filas.length })
    }
    // X12 · El listado de subcuentas (en una sociedad, también los terceros) y los 400 de clientes y proveedores.
    if (u.pathname === '/api/subcuentas' && metodo === 'GET') {
      const todas = e.fichas ?? (e.subcuentas ?? []).map((Codigo) => ({ Codigo, Descripcion: 'inventada' }))
      // A20u · «$filter=Codigo eq 'X'», como el de los apuntes.
      const fc = /Codigo eq '([^']*)'/.exec(u.searchParams.get('$filter') ?? '')
      const filas = fc ? todas.filter((x) => String(x.Codigo) === fc[1]) : todas
      return r(200, filas.length ? pagina(filas, u) : { Datos: [], ResultadosTotales: 0 })
    }
    if (u.pathname === '/api/clientes' || u.pathname === '/api/proveedores') {
      return r(400, { Message: 'Ha intentado acceder a un endpoint de Estimaciones/Autónomos para una empresa Estándar/Sociedades' })
    }
    // X10b · Escribir.
    const cuerpo = () => JSON.parse(String(init?.body ?? 'null')) as Record<string, unknown>
    // A20t · Como ERP10 de verdad (QBO, 04/12): la ficha suelta es «/api/subcuentas/subcuenta/{código}» y contesta 500 a la
    // que no tiene; «/api/subcuentas/{código}» no existe (405).
    if (u.pathname.startsWith('/api/subcuentas/subcuenta/') && metodo === 'GET') {
      const k = decodeURIComponent(u.pathname.split('/').pop() ?? '')
      return (e.subcuentas ?? []).includes(k) ? r(200, { Codigo: k, Descripcion: 'inventada' }) : r(500, { Message: 'Object reference not set to an instance of an object.' })
    }
    if (u.pathname.startsWith('/api/subcuentas/') && u.pathname !== '/api/subcuentas/add' && metodo === 'GET') {
      return r(405, { Message: "The requested resource does not support http method 'GET'." })
    }
    if (u.pathname === '/api/subcuentas/add' && metodo === 'POST') {
      const b = cuerpo()
      if (!b?.Codigo || !b?.Descripcion) return r(400, { Message: 'Faltan Codigo o Descripcion' })
      ;(e.subcuentas ??= []).push(String(b.Codigo))
      return r(200, [b])
    }
    if (u.pathname === '/api/facturas' && metodo === 'GET') {
      const m = /Fecha ge (\d+) and Fecha le (\d+)/.exec(u.searchParams.get('$filter') ?? '')
      const filas = (e.facturas ?? []).filter((f) => !m || (Number(f.Fecha) >= Number(m[1]) && Number(f.Fecha) <= Number(m[2])))
      const top = Number(u.searchParams.get('$top') ?? 200), pag = Number(u.searchParams.get('$skip') ?? 0)
      if (filas.length && pag * top >= filas.length) return r(200, pagina(filas, u))
      return r(200, { Datos: filas.slice(pag * top, pag * top + top), ResultadosTotales: filas.length })
    }
    if (u.pathname === '/api/facturas/add' && metodo === 'POST') {
      const b = cuerpo()
      for (const k of ['Ejercicio', 'Serie', 'TipoAsiento', 'CuentaCliente', 'FechaFactura']) if (b?.[k] == null) return r(400, { Message: `Falta ${k}` })
      if (String(b.Descripcion ?? '').length > 40) return r(400, { Message: 'Descripcion pasa de 40' })
      if (e.fallaFactura && String(b.NumeroFactura ?? '').includes(e.fallaFactura)) return r(500, { Message: 'Error al guardar la factura (inventado)' })
      const usa = [String(b.CuentaCliente), ...((b.Apuntes ?? []) as { Cuenta: string }[]).map((a) => a.Cuenta)]
      const falta = usa.find((k) => !(e.subcuentas ?? usa).includes(k))
      if (falta) return r(400, { Message: `No existe la subcuenta ${falta}` })
      const documento = 1000 + (e.facturas?.length ?? 0) + e.apuntes.length
      // X38 · Una serie que la empresa no tiene, 400 (si se dicen sus series); y si ERP10 «ignora» la serie, la suya.
      if (e.series && !e.ignoraSerie && !e.series.includes(String(b.Serie))) return r(400, { Message: `No existe la serie ${b.Serie}` })
      if (e.ignoraSerie) b.Serie = e.ignoraSerie
      const f: Record<string, unknown> = { ...b, Documento: documento }
      // ESP5 · Un ERP10 que admite la rectificativa pero no guarda que lo es.
      if (e.abonoEnPositivo && Number(b.TotalFactura) < 0) f.CuotaIVA1 = Math.abs(Number(b.CuotaIVA1))
      if (e.pierdeRectificativa) for (const k of ['TipoRectificativa', 'NumeroFacturaRectificativa', 'FechaFacturaRectificativa']) delete f[k]
      ;(e.facturas ??= []).push(f)
      // Como ERP10: el asiento de la factura, con el gasto al debe, el IVA (una sola 472) y el proveedor al haber.
      // X10e · Una emitida (serie 1), al revés: el cliente al debe; los ingresos y el IVA repercutido (una sola 477), al haber.
      const cuotas = Math.round([1, 2, 3].reduce((t, i) => t + Number(b[`CuotaIVA${i}`] ?? 0), 0) * 100) / 100
      const apuntes = (b.Apuntes ?? []) as { Cuenta: string; Importe: number }[]
      // X38 · La emitida se conoce por su TipoAsiento (1), no por la serie (puede ir en la 3). Con retención, la 473 al debe.
      const ret = Number(b.CuotaRetencion ?? 0)
      e.apuntes.push({ Serie: String(b.Serie), Documento: documento, TipoAsiento: 1, Fecha: Number(b.Fecha ?? b.FechaFactura), Detalles: Number(b.TipoAsiento) === 1 ? [
        { Cuenta: String(b.CuentaCliente), Debe: Number(b.TotalFactura), Haber: 0 },
        ...(ret ? [{ Cuenta: e.retencionCuenta ?? '47300000', Debe: ret, Haber: 0 }] : []),
        ...apuntes.map((a) => ({ Cuenta: a.Cuenta, Debe: 0, Haber: a.Importe })),
        ...(cuotas ? [{ Cuenta: e.ivaRepercutido ?? '47700000', Debe: 0, Haber: cuotas }] : []),
      ] : Number(b.TotalFactura) < 0 ? [
        // FRC2 · Como ERP10 (C0009, 3367 y 3368): el asiento de un abono de proveedor, con los tres apuntes al debe en positivo.
        ...apuntes.map((a) => ({ Cuenta: a.Cuenta, Debe: -a.Importe, Haber: 0 })),
        ...(cuotas ? [{ Cuenta: '47200000', Debe: -cuotas, Haber: 0 }] : []),
        { Cuenta: String(b.CuentaCliente), Debe: -Number(b.TotalFactura), Haber: 0 },
      ] : [
        ...apuntes.map((a) => ({ Cuenta: a.Cuenta, Debe: a.Importe, Haber: 0 })),
        ...(cuotas ? [{ Cuenta: '47200000', Debe: cuotas, Haber: 0 }] : []),
        // FRC1 · La retención de una recibida, en la subcuenta de su tipo (A28). A una ISP no le pone su 477, tampoco con ProrrataIva (FRC2, C0009, 3370).
        ...(ret && !e.sinRetencionEnElAsiento ? [{ Cuenta: ({ 1: '47510015', 5: '47510001' } as Record<number, string>)[Number(b.TipoRetencion)] ?? '47510000', Debe: 0, Haber: ret }] : []),
        { Cuenta: String(b.CuentaCliente), Debe: 0, Haber: Number(b.TotalFactura) + (e.sinRetencionEnElAsiento ? ret : 0) },
      ] })
      return r(200, f)
    }
    if (u.pathname === '/api/apuntes/update' && metodo === 'PUT') {
      // FRC2 · Cambia las líneas de un asiento que ya está, por su número; la factura no cambia (C0009, 26/12). Se puede pedir que no, o que la estropee.
      const b = cuerpo() as { Serie?: string; Documento?: number; Fecha?: number; Detalles?: { Cuenta: string; Debe?: number; Haber?: number }[] }
      if (e.noCorrige) return r(400, { Message: 'No se puede modificar (inventado)' })
      const ap = e.apuntes.find((a) => a.Serie === String(b.Serie) && a.Documento === Number(b.Documento))
      if (!ap) return r(404, { Message: 'No encontrado' })
      ap.Detalles = (b.Detalles ?? []).map((l) => ({ Cuenta: l.Cuenta, Debe: Number(l.Debe ?? 0), Haber: Number(l.Haber ?? 0) }))
      if (b.Fecha && !e.noCambiaLaFecha) ap.Fecha = Number(b.Fecha)
      if (e.corregirCambiaElIva) for (const f of (e.facturas ?? []).filter((q) => q.Documento === ap.Documento)) f.CuotaIVA1 = 0
      return r(200, { ...ap, Ejercicio: '2026' })
    }
    if (u.pathname === '/api/apuntes/add' && metodo === 'POST') {
      // X10d · Como ERP10: un asiento general (TipoAsiento 0), con su número de documento. Si se pide, falla (para probar que los demás siguen).
      const b = cuerpo() as { Ejercicio?: string; Serie?: string; Fecha?: number; Descripcion?: string; Detalles?: { Cuenta: string; Debe?: number; Haber?: number }[] }
      for (const k of ['Ejercicio', 'Serie', 'Fecha'] as const) if (b?.[k] == null) return r(400, { Message: `Falta ${k}` })
      if (e.fallaAsiento && (b.Descripcion ?? '').includes(e.fallaAsiento)) return r(500, { Message: 'Error al guardar el asiento (inventado)' })
      const falta = (b.Detalles ?? []).map((l) => l.Cuenta).find((k) => !(e.subcuentas ?? [k]).includes(k))
      if (falta) return r(400, { Message: `No existe la subcuenta ${falta}` })
      const d = (b.Detalles ?? []).reduce((t, l) => t + Math.round(Number(l.Debe ?? 0) * 100), 0), h = (b.Detalles ?? []).reduce((t, l) => t + Math.round(Number(l.Haber ?? 0) * 100), 0)
      if (d !== h) return r(400, { Message: 'El asiento no cuadra' })
      const documento = 5000 + e.apuntes.length
      const ap = { Serie: String(b.Serie), Documento: documento, TipoAsiento: 0, Fecha: Number(b.Fecha), Detalles: (b.Detalles ?? []).map((l) => ({ Cuenta: l.Cuenta, Debe: Number(l.Debe ?? 0), Haber: Number(l.Haber ?? 0) })) }
      e.apuntes.push(ap)
      return r(200, { ...ap, Ejercicio: b.Ejercicio, Descripcion: b.Descripcion })
    }
    if (u.pathname === '/api/facturas/upload' && metodo === 'POST') {
      if (e.sinAlmacen) return r(500, { Message: 'The specified container does not exist.' })
      const b = cuerpo()
      ;(e.pdfs ??= []).push({ Ejercicio: String(b.Ejercicio), Serie: String(b.Serie), Documento: Number(b.Documento), NombreArchivo: String(b.NombreArchivo), bytes: String(b.Archivo ?? '').length })
      return r(200, b)
    }
    if (u.pathname === '/api/apuntes/resumen') {
      // X10b · Por tipo: el nombre que da ERP10 (DescripcionTipoIntroduccion) y «Numero», que cuenta LÍNEAS.
      // Sin fechas, el resumen entero, por año, mes y tipo (como el de Llorente29 del 19/11).
      const a = Number(u.searchParams.get('fechaInicio') ?? 0), b = Number(u.searchParams.get('fechaFinal') ?? 99999999)
      const por = new Map<string, { Ejercicio: number; Mes: number; t: number; n: number }>()
      for (const x of e.apuntes) {
        if (x.Fecha < a || x.Fecha > b) continue
        const k = `${Math.floor(x.Fecha / 100)}:${x.TipoAsiento}`
        const y = por.get(k) ?? { Ejercicio: Math.floor(x.Fecha / 10000), Mes: Math.floor(x.Fecha / 100) % 100, t: x.TipoAsiento, n: 0 }
        y.n += x.Detalles.length
        por.set(k, y)
      }
      return r(200, [...por.values()].map((y) => ({ Ejercicio: y.Ejercicio, Mes: y.Mes, TipoIntroduccion: y.t, DescripcionTipoIntroduccion: NOMBRES_DE_TIPO[y.t] ?? `Tipo ${y.t}`, Numero: y.n })))
    }
    return r(404, { Message: 'No encontrado' })
  }) as typeof fetch
  return { fetch: f, vistas }
}
