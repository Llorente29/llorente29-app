// src/modules/conta/empresa/ApartadoSalidaErp10.tsx
//
// X04 · «Salida a ERP10» en Ajustes › Ejercicio, al lado de «Enviar a Diez»
// (ApartadoEnviarDiez.tsx es el modelo). Un extra temporal, por empresa: lo que se
// contabiliza en Sumied sale en ficheros para importarlos en ERP10.
//
//   · Encendida / apagada (apagada por defecto). Con el envío a Diez encendido no
//     se puede: se ve el mensaje que da la función.
//   · El código de la empresa en ERP10, cuántas cifras tienen sus subcuentas (8
//     si no se dice), desde qué día sale (si no se dice, el día de inicio) y la
//     carpeta del ordenador de ERP10 donde se dejan los PDF (si no se dice,
//     C:\Sumied\<código>\).
//   · Después de la primera salida, las cifras ya no se cambian: se ven en gris, con su porqué.
//   · X38 · El código sí: para pasar de una copia de pruebas de la empresa en ERP10 a la buena. Antes de guardarlo, dice
//     qué pasa (lo que salió al código de antes deja de contar como salido) y pide que se confirme.
//   · Cada cambio confirma con lo que ha quedado (regla 8), con el texto de la base.
//   · X05: «Desde qué día sale», con el campo de fecha de Sumied (dd/mm/aaaa en
//     español, sea cual sea el idioma del navegador), no el nativo del navegador,
//     que en la captura del X04 salió en inglés («10/01/2026» por el 1 de octubre).
//   · X33: «Las facturas las emite Cegid: no se suben las de Sumied», con su propio botón (se guarda al pulsarlo y
//     confirma con la frase de la base, regla 8), y cuándo y quién lo cambió.
//   · X39: «Cómo lleva ERP10 la contabilidad»: dos botones a la vista, «Plan general (con cuentas)» y «Libro de ingresos
//     (autónomo)», con una frase debajo de cada uno; con el libro, la actividad de ERP10 y el grupo de ingresos (el de
//     todas las series y, si una va en otro, el suyo). Se guarda con su botón y confirma con la frase de la base.

import { useEffect, useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { rutaLibros } from '@/config/navegacion'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { CampoTexto, Resultado, TarjetaApartado } from '@/modules/conta/empresa/campos'
import { TarjetaCargando } from '@/modules/conta/ui/piezas'
import { CampoFecha } from '@/modules/conta/ui/fecha/CampoFecha'
import { leerCobrosAlDia, leerFacturasAlEmitir, leerFacturasFuera, leerSalidaEmpresa, ponerCarpeta, ponerCobrosAlDia, ponerFacturasAlEmitir, ponerFacturasFuera, ponerPruebas, ponerSalida, type SalidaEmpresa } from '@/modules/conta/services/erp10Service'
import { comoVanLosCobros, type CobrosAlDia as DatosCobros } from '@/modules/conta/erp10/cobrosAlDia'
import { comoVa, type TraidaSola } from '@/modules/conta/erp10/traidaSola'
import { leerTraidaSola, ponerTraidaSola } from '@/modules/conta/services/traidaSolaService'
import type { TraidaLibros } from '@/modules/conta/erp10/traidaLibros'
import { leerTraidaLibros } from '@/modules/conta/services/traidaLibrosService'
import { EntraSoloAutonomo } from '@/modules/conta/empresa/EntraSoloAutonomo'
import { igualarCodigoDeLaConexion } from '@/modules/conta/services/erp10ApiService'
import { aFacturasFuera, NOMBRE_FACTURAS_FUERA, quienLoCambio, type FacturasFuera } from '@/modules/conta/erp10/qbo'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { Quien } from '@/modules/conta/empresa/apartados'
import { refrescarContextoEsqueleto } from '@/modules/conta/esqueleto/useEsqueleto'
import { leerModoSalida, leerSeriesDeFacturas, ponerModoSalida } from '@/modules/conta/services/libroIngresosService'
import { enPruebaDeEmpresa } from '@/modules/conta/despacho/api'
import { textoEnPrueba } from '@/modules/conta/despacho/altaBloque'
import type { ModoErp10, ModoSalida } from '@/modules/conta/erp10/libroIngresos'

export function ApartadoSalidaErp10({ quien, movil, nombre }: { quien: Quien; movil: boolean; nombre: string | null }) {
  const [salida, setSalida] = useState<SalidaEmpresa | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  /** ALT7d · Día (dd/mm) del alta en bloque si la empresa está en prueba. */
  const [enPrueba, setEnPrueba] = useState<string | null>(null)
  const [encendida, setEncendida] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [pruebas, setPruebas] = useState(false)
  const [cifras, setCifras] = useState('8')
  const [desde, setDesde] = useState('')
  const idDesde = useId()
  const [carpeta, setCarpeta] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  /** X38 · El cambio de código con cosas ya salidas, esperando a que se confirme. */
  const [confirmarCodigo, setConfirmarCodigo] = useState(false)

  useEffect(() => {
    let vivo = true
    leerSalidaEmpresa(quien.accountId, quien.companyId).then((x) => {
      if (!vivo) return
      setSalida(x); setError(null)
      setEncendida(x.encendida); setCodigo(x.codigo ?? ''); setPruebas(x.pruebas === true); setCifras(String(x.largo ?? 8)); setDesde(x.desde ?? ''); setCarpeta(x.carpeta ?? '')
    }, (e: unknown) => { if (vivo) { setError(e instanceof Error ? e.message : String(e)); setSalida(null) } })
    return () => { vivo = false }
  }, [quien.accountId, quien.companyId, vuelta])

  useEffect(() => {
    let vivo = true
    enPruebaDeEmpresa(quien.accountId, quien.companyId).then((f) => { if (vivo) setEnPrueba(f) }, () => { if (vivo) setEnPrueba(null) })
    return () => { vivo = false }
  }, [quien.accountId, quien.companyId, vuelta])

  if (!salida && !error) return <TarjetaCargando />
  const fijos = (salida?.lotes ?? 0) > 0
  const porDefecto = `C:\\Sumied\\${codigo.trim() || '<código>'}\\`
  const codigoAntes = salida?.codigo ?? null
  const cambiaCodigo = fijos && !!codigoAntes && !!codigo.trim() && codigo.trim() !== codigoAntes

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (cambiaCodigo && !confirmarCodigo) { setConfirmarCodigo(true); setHecho(null); setFallo(null); return }
    setConfirmarCodigo(false)
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      const largo = Number(cifras)
      const textos: string[] = []
      textos.push(await ponerSalida(quien.companyId, {
        encender: encendida, codigo: codigo.trim() || null, largo: Number.isFinite(largo) && cifras.trim() ? largo : null, desde: desde || null, quien: nombre,
      }))
      if (encendida && (carpeta.trim() || null) !== (salida?.carpeta ?? null)) textos.push(await ponerCarpeta(quien.companyId, carpeta, nombre))
      // X38 · La empresa de pruebas, después del código (la salida ya tiene fila).
      if (pruebas !== (salida?.pruebas === true)) textos.push(await ponerPruebas(quien.companyId, pruebas, nombre))
      // X38 · La conexión con ERP10 de la sociedad, con el mismo código (si la cuenta está conectada).
      if (codigo.trim() && codigo.trim() !== (salida?.codigo ?? '')) await igualarCodigoDeLaConexion(quien.accountId, quien.companyId, codigo.trim(), nombre).catch(() => false)
      setHecho(textos.join(' '))
      setVuelta((v) => v + 1)
      // X08 · Encender o apagar la salida enciende o apaga su entrada (Libros › Cierre) sin recargar.
      refrescarContextoEsqueleto()
    } catch (x) {
      setFallo(`No se ha cambiado: ${x instanceof Error ? x.message : 'no ha contestado'}`)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <TarjetaApartado titulo="Salida a ERP10" movil={movil}>
      <form onSubmit={(e) => { void guardar(e) }} style={{ display: 'flex', flexDirection: 'column', gap: 10 }} aria-label="Salida a ERP10">
        {enPrueba && <p className="cx-ayuda cxt-ambar" role="note" data-prueba="en-prueba-alta-bloque" style={{ margin: 0 }}>{textoEnPrueba(enPrueba)}</p>}
        <label className="cx-campo" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <input type="checkbox" role="switch" checked={encendida} disabled={ocupado} aria-describedby="salida-erp10-ayuda"
            onChange={(e) => setEncendida(e.target.checked)} />
          <span className="cx-etiqueta" style={{ margin: 0 }}>{encendida ? 'Encendida' : 'Apagada'}</span>
        </label>
        <p className="cx-ayuda" id="salida-erp10-ayuda" style={{ margin: 0 }}>
          Es temporal: sirve para llevar esta empresa en Sumied y en ERP10 a la vez. Encendida, cada mes sacas de Sumied las cuentas nuevas,
          las facturas emitidas y recibidas y sus PDF, y los importas en ERP10.{salida?.encendida ? <> Se hace en <Link className="cx-enlace" to={rutaLibros('cierre', 'salida-erp10')}>Salida a ERP10</Link>.</> : null}
        </p>
        <CampoTexto etiqueta="Código de la empresa en ERP10" valor={codigo} cambiar={(v) => { setCodigo(v); setConfirmarCodigo(false) }} modo="numeric" deshabilitado={ocupado}
          ayuda={fijos ? `Ya ha salido algo a la empresa ${codigoAntes ?? ''}. Cámbialo solo para pasar de una copia de pruebas a la empresa buena (o al revés).` : 'Es el número que sale entre corchetes arriba, en ERP10. Para probar antes, pon el de una copia de la empresa.'} />
        <label className="cx-campo" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} data-prueba="empresa-de-pruebas">
          <input type="checkbox" checked={pruebas} disabled={ocupado} aria-describedby="salida-erp10-pruebas" onChange={(e) => { setPruebas(e.target.checked); setConfirmarCodigo(false) }} />
          <span className="cx-etiqueta" style={{ margin: 0 }}>Es la empresa de pruebas de ERP10</span>
        </label>
        <p className="cx-ayuda" id="salida-erp10-pruebas" style={{ margin: 0 }}>
          Márcalo si el código es el de una empresa de pruebas del despacho (con otro NIF): se puede enviar a ella sin que el NIF sea el de esta
          empresa, y lo que salga allí no cuenta para la buena. Para pasar a la buena, pon su código y desmárcalo.
        </p>
        <CampoTexto etiqueta="Cifras de las subcuentas en ERP10" valor={cifras} cambiar={setCifras} modo="numeric" deshabilitado={ocupado || fijos}
          ayuda={fijos ? 'Ya han salido cuentas con estas cifras: no se cambian.' : 'Si no lo sabes, 8. Las cuentas de Sumied se rellenan con ceros por el medio.'} />
        <div className="cx-campo">
          <label htmlFor={idDesde}>Desde qué día sale</label>
          <CampoFecha id={idDesde} className="cx-input" valor={desde} alCambiar={setDesde} disabled={ocupado} aria-describedby={`${idDesde}-ayuda`} />
          <span id={`${idDesde}-ayuda`} className="cx-ayuda">Si no lo dices, el día en que la empresa empezó en Sumied.</span>
        </div>
        <CampoTexto etiqueta="Carpeta de los PDF en el ordenador de ERP10" valor={carpeta} cambiar={setCarpeta} deshabilitado={ocupado}
          ayuda={`Si no lo dices, ${porDefecto}. Tiene que ser la misma carpeta donde descomprimas los PDF. ERP10 los busca ahí.`} />
        {confirmarCodigo && cambiaCodigo && (
          <div role="alertdialog" aria-label="Cambiar la empresa de ERP10" data-prueba="cambiar-codigo-erp10"
            style={{ border: '1px solid #e0b252', background: '#fff8e8', borderRadius: 8, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p style={{ margin: 0 }}>
              Vas a pasar de la empresa <strong>{codigoAntes}</strong> a la <strong>{codigo.trim()}</strong> de ERP10. Lo que salió a la {codigoAntes} deja de
              contar como salido: vuelve a «lo que sale» y la primera factura de cada clase vuelve a salir sola, para probar. En la {codigoAntes} de ERP10 no se borra nada.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="cx-boton-sec" onClick={() => { setConfirmarCodigo(false); setCodigo(codigoAntes ?? '') }} disabled={ocupado}>No, dejar la {codigoAntes}</button>
              <button type="submit" className="cx-boton" disabled={ocupado}>Sí, pasar a la {codigo.trim()}</button>
            </div>
          </div>
        )}
        {!confirmarCodigo && <div><button type="submit" className="cx-boton" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar'}</button></div>}
      </form>
      {salida?.cambiadoPor && salida.cambiadoEn && <p className="cx-ayuda" style={{ margin: 0 }}>Lo cambió {salida.cambiadoPor} el {fechaLarga(salida.cambiadoEn.slice(0, 10))}.</p>}
      {error && <p className="cx-ayuda cxt-ambar" role="note">No he podido leer la salida a ERP10: {error}</p>}
      <Resultado hecho={hecho} fallo={fallo} />
      <ComoLlevaErp10 accountId={quien.accountId} companyId={quien.companyId} nombre={nombre} />
      <FacturasAlEmitir key={`al-emitir-${vuelta}`} accountId={quien.accountId} companyId={quien.companyId} nombre={nombre} />
      <CobrosAlDia key={`cobros-al-dia-${vuelta}`} accountId={quien.accountId} companyId={quien.companyId} nombre={nombre} />
      <EntraSolo key={`entra-solo-${vuelta}`} accountId={quien.accountId} companyId={quien.companyId} nombre={nombre} />
      <FacturasDeCegid companyId={quien.companyId} nombre={nombre} />
    </TarjetaApartado>
  )
}

/**
 * ESP4 · «Las facturas salen a ERP10 al emitirse»: encendido, cada factura emitida sale en cuanto tiene su PDF; apagado, las de
 * «Facturar el mes» esperan a que cuadren los cobros del mes. Un autónomo no lo tiene: el suyo está en «Salida a ERP10».
 */
function FacturasAlEmitir({ accountId, companyId, nombre }: { accountId: string; companyId: string; nombre: string | null }) {
  const [puesto, setPuesto] = useState<boolean | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    Promise.all([leerFacturasAlEmitir(accountId, companyId), leerModoSalida(accountId, companyId)]).then(([x, m]) => { if (vivo) setPuesto(m.modo === 'libro_ingresos' ? null : x) },
      (e: unknown) => { if (vivo) setFallo(`No he podido leer si las facturas salen al emitirse: ${e instanceof Error ? e.message : String(e)}`) })
    return () => { vivo = false }
  }, [accountId, companyId, vuelta])

  async function cambiar(encendido: boolean) {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      setHecho(await ponerFacturasAlEmitir(companyId, encendido, nombre))
      setVuelta((v) => v + 1)
    } catch (x) {
      setFallo(`No se ha cambiado: ${x instanceof Error ? x.message : 'no ha contestado'}`)
    } finally {
      setOcupado(false)
    }
  }

  if (puesto === null) return fallo ? <Resultado hecho={null} fallo={fallo} /> : null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }} data-prueba="facturas-al-emitir">
      <label className="cx-campo" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <input type="checkbox" role="switch" checked={puesto} disabled={ocupado} aria-describedby="facturas-al-emitir-ayuda"
          onChange={(e) => { void cambiar(e.target.checked) }} />
        <span className="cx-etiqueta" style={{ margin: 0 }}>Las facturas salen a ERP10 al emitirse</span>
      </label>
      <p className="cx-ayuda" id="facturas-al-emitir-ayuda" style={{ margin: 0 }}>
        Encendido, cada factura emitida sale sola a ERP10 en cuanto tiene su PDF. Apagado, las de «Facturar el mes» esperan a que cuadren
        todos los cobros del mes. Si una lleva más de dos horas sin entrar, se avisa por correo. Se guarda al pulsarlo.
      </p>
      <Resultado hecho={hecho} fallo={fallo} />
    </div>
  )
}

/** ESP7 · «Los cobros salen a ERP10 cada día»: el interruptor y cómo fue la última pasada. Un autónomo no lo tiene. */
function CobrosAlDia({ accountId, companyId, nombre }: { accountId: string; companyId: string; nombre: string | null }) {
  const [puesto, setPuesto] = useState<DatosCobros | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    Promise.all([leerCobrosAlDia(accountId, companyId), leerModoSalida(accountId, companyId)]).then(([x, m]) => { if (vivo) setPuesto(m.modo === 'libro_ingresos' ? null : x) },
      (e: unknown) => { if (vivo) setFallo(`No he podido leer si los cobros salen cada día: ${e instanceof Error ? e.message : String(e)}`) })
    return () => { vivo = false }
  }, [accountId, companyId, vuelta])

  async function cambiar(encendido: boolean) {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      setHecho(await ponerCobrosAlDia(companyId, encendido, nombre))
      setVuelta((v) => v + 1)
    } catch (x) {
      setFallo(`No se ha cambiado: ${x instanceof Error ? x.message : 'no ha contestado'}`)
    } finally {
      setOcupado(false)
    }
  }

  if (puesto === null) return fallo ? <Resultado hecho={null} fallo={fallo} /> : null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }} data-prueba="cobros-al-dia">
      <label className="cx-campo" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <input type="checkbox" role="switch" checked={puesto.encendido} disabled={ocupado} aria-describedby="cobros-al-dia-ayuda"
          onChange={(e) => { void cambiar(e.target.checked) }} />
        <span className="cx-etiqueta" style={{ margin: 0 }}>Los cobros salen a ERP10 cada día</span>
      </label>
      <p className="cx-ayuda" id="cobros-al-dia-ayuda" style={{ margin: 0 }}>
        Encendido, cada cobro con su cliente y su factura sale solo a ERP10, sin esperar a que cuadre el mes. Esperan los que no se sabe de quién
        son o qué pagan, con su porqué en «Salida a ERP10». Apagado, no sale ninguno hasta que cuadre el mes entero. Se guarda al pulsarlo.
      </p>
      {comoVanLosCobros(puesto) && <p className="cx-ayuda" style={{ margin: 0 }} data-prueba="cobros-al-dia-como">{comoVanLosCobros(puesto)}</p>}
      <Resultado hecho={hecho} fallo={fallo} />
    </div>
  )
}

/**
 * ESP6 · «Lo que se mete en ERP10 entra solo en Sumied»: encendido, Sumied mira ERP10 cada diez minutos y mete lo que no tenía; apagado, solo con el
 * botón «Traer lo nuevo de ERP10». Un autónomo en estimación directa tiene el suyo, uno para todos los del despacho (TLA1, EntraSoloAutonomo).
 */
function EntraSolo({ accountId, companyId, nombre }: { accountId: string; companyId: string; nombre: string | null }) {
  const [t, setT] = useState<TraidaSola | null>(null)
  const [libros, setLibros] = useState<TraidaLibros | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    const leido = (que: string) => (e: unknown) => { if (vivo) setFallo(`${que}: ${e instanceof Error ? e.message : String(e)}`); return null }
    // Lo de los autónomos, aparte: si no se puede leer, una sociedad sigue teniendo su interruptor.
    Promise.all([leerTraidaSola(companyId), leerModoSalida(accountId, companyId), leerTraidaLibros(companyId).catch(leido('No he podido leer si lo de los autónomos entra solo'))]).then(([x, m, l]) => {
      if (!vivo) return
      setLibros(l?.autonomo ? l : null)
      setT(m.modo === 'libro_ingresos' || l?.autonomo ? null : x)
    },
      (e: unknown) => { if (vivo) setFallo(`No he podido leer si lo de ERP10 entra solo: ${e instanceof Error ? e.message : String(e)}`) })
    return () => { vivo = false }
  }, [accountId, companyId, vuelta])

  async function cambiar(encendida: boolean) {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      setHecho(await ponerTraidaSola(companyId, encendida, nombre))
      setVuelta((v) => v + 1)
    } catch (x) {
      setFallo(`No se ha cambiado: ${x instanceof Error ? x.message : 'no ha contestado'}`)
    } finally {
      setOcupado(false)
    }
  }

  if (libros) return <EntraSoloAutonomo companyId={companyId} nombre={nombre} t={libros} alCambiar={() => { setVuelta((v) => v + 1) }} />
  if (t === null) return fallo ? <Resultado hecho={null} fallo={fallo} /> : null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }} data-prueba="entra-solo">
      <label className="cx-campo" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <input type="checkbox" role="switch" checked={t.encendida} disabled={ocupado} aria-describedby="entra-solo-ayuda" onChange={(e) => { void cambiar(e.target.checked) }} />
        <span className="cx-etiqueta" style={{ margin: 0 }}>Lo que se mete en ERP10 entra solo en Sumied</span>
      </label>
      <p className="cx-ayuda" id="entra-solo-ayuda" style={{ margin: 0 }}>
        Encendido, Sumied mira ERP10 cada diez minutos y mete lo que no tenía, sin repetir lo que salió de aquí. Lo que se parece a algo que ya está no entra:
        avisa por correo y sale en el paso 3 de «Salida a ERP10». Se guarda al pulsarlo.{t.encendida ? ` ${comoVa(t)}` : ''}
      </p>
      <Resultado hecho={hecho} fallo={fallo} />
    </div>
  )
}

/** X33 · «Las facturas las emite Cegid: no se suben las de Sumied»: encendido, ninguna factura de la empresa sale a ERP10. */
function FacturasDeCegid({ companyId, nombre }: { companyId: string; nombre: string | null }) {
  const [f, setF] = useState<FacturasFuera | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    leerFacturasFuera(companyId, `${hoyEnMadrid().slice(0, 7)}-01`).then((x) => { if (vivo) setF(aFacturasFuera(x)) },
      (e: unknown) => { if (vivo) setFallo(`No he podido leer si las facturas las emite Cegid: ${e instanceof Error ? e.message : String(e)}`) })
    return () => { vivo = false }
  }, [companyId, vuelta])

  async function cambiar(encendido: boolean) {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      setHecho(await ponerFacturasFuera(companyId, encendido, nombre))
      setVuelta((v) => v + 1)
    } catch (x) {
      setFallo(`No se ha cambiado: ${x instanceof Error ? x.message : 'no ha contestado'}`)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }} data-prueba="facturas-cegid">
      <label className="cx-campo" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <input type="checkbox" role="switch" checked={f?.encendido ?? false} disabled={ocupado || !f} aria-describedby="facturas-cegid-ayuda"
          onChange={(e) => { void cambiar(e.target.checked) }} />
        <span className="cx-etiqueta" style={{ margin: 0 }}>{NOMBRE_FACTURAS_FUERA}</span>
      </label>
      <p className="cx-ayuda" id="facturas-cegid-ayuda" style={{ margin: 0 }}>
        Encendido, ninguna factura de Sumied de esta empresa sale a ERP10, ni emitida ni recibida: las lleva Cegid y saldrían dos veces.
        Los demás asientos (cobros, pagos, bancos) salen como siempre. Se guarda al pulsarlo.
      </p>
      {f && quienLoCambio(f) && <p className="cx-ayuda" style={{ margin: 0 }}>{quienLoCambio(f)}</p>}
      <Resultado hecho={hecho} fallo={fallo} />
    </div>
  )
}

const MODOS: { modo: ModoErp10; titulo: string; frase: string }[] = [
  { modo: 'plan_general', titulo: 'Plan general (con cuentas)',
    frase: 'Para una sociedad. Salen las facturas emitidas y recibidas, los asientos y las cuentas nuevas, y se comprueba con el sumas y saldos.' },
  { modo: 'libro_ingresos', titulo: 'Libro de ingresos (autónomo)',
    frase: 'Para un autónomo en estimación directa. Sale un solo Excel con las facturas emitidas, sin cuentas ni asientos.' },
]

/** X39 · Cómo lleva ERP10 la contabilidad de la empresa: plan general o libro de ingresos (con su actividad y su grupo). */
function ComoLlevaErp10({ accountId, companyId, nombre }: { accountId: string; companyId: string; nombre: string | null }) {
  const [m, setM] = useState<ModoSalida | null>(null)
  const [series, setSeries] = useState<string[]>([])
  const [vuelta, setVuelta] = useState(0)
  const [modo, setModo] = useState<ModoErp10>('plan_general')
  const [actividad, setActividad] = useState('')
  const [grupo, setGrupo] = useState('')
  const [porSerie, setPorSerie] = useState<Record<string, string>>({})
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    Promise.all([leerModoSalida(accountId, companyId), leerSeriesDeFacturas(accountId, companyId)]).then(([x, ss]) => {
      if (!vivo) return
      setM(x); setSeries(ss); setModo(x.modo); setActividad(x.actividad ?? ''); setGrupo(x.grupos['*'] ?? '')
      setPorSerie(Object.fromEntries(Object.entries(x.grupos).filter(([k]) => k !== '*')))
    }, (e: unknown) => { if (vivo) setFallo(`No he podido leer cómo lleva ERP10 la contabilidad: ${e instanceof Error ? e.message : String(e)}`) })
    return () => { vivo = false }
  }, [accountId, companyId, vuelta])

  async function guardar(e: FormEvent) {
    e.preventDefault()
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      const grupos: Record<string, string> = {}
      if (grupo.trim()) grupos['*'] = grupo.trim()
      for (const [k, v] of Object.entries(porSerie)) if (v.trim() && v.trim() !== grupo.trim()) grupos[k] = v.trim()
      setHecho(await ponerModoSalida(companyId, { modo, actividad: actividad.trim() || null, grupos, quien: nombre }))
      setVuelta((v) => v + 1)
    } catch (x) {
      setFallo(`No se ha cambiado: ${x instanceof Error ? x.message : 'no ha contestado'}`)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <form onSubmit={(e) => { void guardar(e) }} className="cx-como-erp10" aria-label="Cómo lleva ERP10 la contabilidad" data-prueba="como-lleva-erp10">
      <h3 className="cx-etiqueta" style={{ margin: 0 }}>Cómo lleva ERP10 la contabilidad de esta empresa</h3>
      <div className="cx-como-erp10-botones" role="group" aria-label="Cómo lleva ERP10 la contabilidad">
        {MODOS.map((x) => (
          <button key={x.modo} type="button" className="cx-como-erp10-boton" aria-pressed={modo === x.modo} disabled={ocupado || !m} onClick={() => setModo(x.modo)}>
            <strong>{x.titulo}</strong>
            <span>{x.frase}</span>
          </button>
        ))}
      </div>
      {modo === 'libro_ingresos' && <>
        <CampoTexto etiqueta="Actividad en ERP10" valor={actividad} cambiar={setActividad} modo="numeric" deshabilitado={ocupado}
          ayuda="El número de la actividad con la que van sus facturas (en ERP10, en «Introducción de facturas expedidas»). Por ejemplo, 2." />
        <CampoTexto etiqueta="Grupo de ingresos" valor={grupo} cambiar={setGrupo} deshabilitado={ocupado}
          ayuda="El código del grupo en ERP10, el de casi todas sus facturas. Por ejemplo, 01 (Ingresos de explotación)." />
        {series.length > 1 && (
          <div className="cx-campo">
            <span className="cx-etiqueta">Si una serie va en otro grupo</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {series.map((k) => (
                <label key={k} className="cx-campo" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <span>Serie {k}</span>
                  <input className="cx-input" style={{ width: 80 }} value={porSerie[k] ?? ''} placeholder={grupo || '—'} disabled={ocupado} aria-label={`Grupo de ingresos de la serie ${k}`}
                    onChange={(e) => setPorSerie((p) => ({ ...p, [k]: e.target.value }))} />
                </label>
              ))}
            </div>
            <span className="cx-ayuda">Vacía, va en el grupo de arriba. Por ejemplo, la de Contasimple en «Otros ingresos».</span>
          </div>
        )}
      </>}
      <div><button type="submit" className="cx-boton" disabled={ocupado || !m}>{ocupado ? 'Guardando…' : 'Guardar cómo lo lleva ERP10'}</button></div>
      {m?.cambiadoPor && m.cambiadoEn && <p className="cx-ayuda" style={{ margin: 0 }}>Lo cambió {m.cambiadoPor} el {fechaLarga(m.cambiadoEn.slice(0, 10))}.</p>}
      <Resultado hecho={hecho} fallo={fallo} />
    </form>
  )
}
