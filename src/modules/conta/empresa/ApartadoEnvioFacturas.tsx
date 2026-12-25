// src/modules/conta/empresa/ApartadoEnvioFacturas.tsx
//
// R23i · «Envío de facturas a clientes» en Ajustes › Ejercicio, debajo de «Facturar con Sumied». Solo en una empresa del
// sector Gestoría. Dos cosas:
//   · el interruptor, APAGADO al nacer: con él apagado no se puede enviar ninguna factura (lo comprueba la base, no solo
//     esta pantalla). Lo enciende un administrador;
//   · el texto del correo: asunto y cuerpo con {cliente}, {numero}, {mes} y {empresa}. Vacío, el borrador de Sumied (lo
//     aprueban Julio y QBO). Con la vista previa al lado, con una factura inventada. Y, si hace falta, el remitente propio
//     (solo sale si su dominio está verificado en el servicio de correo) y a dónde van las respuestas.
// R23s · Y POR DÓNDE SALEN: el Gmail de la empresa («Conectar con Google», EnvioPorGmail) o, la otra opción, el servicio
// de correo de Sumied (para empresas sin Google o con su dominio verificado). La empresa elige una; al nacer, Gmail.
// 25/12 · Y si las que Sumied emite sola salen solas: «Envío automático» (EnvioAutomatico), desconectado al nacer y solo del administrador
// de Sumied.
// Encender, apagar o guardar confirma o falla en pantalla (regla 8).

import { useEffect, useState, type ChangeEvent } from 'react'
import { Resultado, TarjetaApartado } from '@/modules/conta/empresa/campos'
import { TarjetaCargando } from '@/modules/conta/ui/piezas'
import { fechaLarga } from '@/modules/conta/lib/formato'
import type { Quien } from '@/modules/conta/empresa/apartados'
import { useGestoria } from '@/modules/conta/marco/nuevo/contexto'
import { cambiarViaEnvio, encenderEnvio, guardarFirma, guardarTextoEnvio, leerAjusteEnvio, leerFirma, type AjusteEnvio, type FirmaEmpresa } from '@/modules/conta/services/enviarFacturasService'
import { EnvioAutomatico } from '@/modules/conta/empresa/EnvioAutomatico'
import { EnvioPorGmail } from '@/modules/conta/empresa/EnvioPorGmail'
import { FirmaCorreoCampos } from '@/modules/conta/empresa/FirmaCorreoCampos'
import { leerLogo } from '@/modules/conta/empresa/leerLogo'
import { ASUNTO_BORRADOR, CUERPO_BORRADOR, correoFacturaQbo, marcaQueNoVale } from '../../../../supabase/functions/_shared/facturaQboCorreo'

const FIRMA_VACIA: FirmaEmpresa = { activa: false, nombre: '', empresa: '', lema: '', direccion: '', telefonos: '', correo: '', aviso: '', logoTipo: null, logoB64: null, cambiadoAt: null, cambiadoPor: null }

const EJEMPLO = { cliente: 'Cliente de Ejemplo, S.L.', numero: '2026/1/2750', mes: '2026-11', empresa: 'Tu empresa', emisor: 'Tu empresa, S.L. (B00000000)', marca: 'QBO · Tu nombre', servicios: 'Gestoría mensual', cobro: 'Esta factura corresponde al cargo de 59,00 € que se hizo el 3 de noviembre de 2026 por domiciliación bancaria: no tiene que pagar nada más.' }

export function ApartadoEnvioFacturas({ quien, movil, nombre }: { quien: Quien; movil: boolean; nombre: string | null }) {
  const gestoria = useGestoria()
  const [a, setA] = useState<AjusteEnvio | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [vuelta, setVuelta] = useState(0)
  const [asunto, setAsunto] = useState('')
  const [cuerpo, setCuerpo] = useState('')
  const [remitente, setRemitente] = useState('')
  const [responder, setResponder] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [firma, setFirma] = useState<FirmaEmpresa>(FIRMA_VACIA)
  // El logo recién elegido (aún sin guardar): undefined, el guardado; null, quitarlo.
  const [logoNuevo, setLogoNuevo] = useState<{ tipo: string; b64: string } | null | undefined>(undefined)

  useEffect(() => {
    if (!gestoria) return
    let vivo = true
    leerFirma(quien.companyId).then((x) => { if (vivo) { setFirma(x); setLogoNuevo(undefined) } }, () => undefined)
    return () => { vivo = false }
  }, [quien.companyId, vuelta, gestoria])

  useEffect(() => {
    if (!gestoria) return
    let vivo = true
    leerAjusteEnvio(quien.companyId).then((x) => {
      if (!vivo) return
      setA(x); setError(null)
      setAsunto(x.asunto ?? ASUNTO_BORRADOR); setCuerpo(x.cuerpo ?? CUERPO_BORRADOR); setRemitente(x.remitente ?? ''); setResponder(x.responderA ?? '')
    }, (e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [quien.companyId, vuelta, gestoria])

  if (!gestoria) return null
  if (!a && !error) return <TarjetaCargando />

  async function cambiar(on: boolean) {
    setOcupado(true); setHecho(null); setFallo(null)
    try { setHecho((await encenderEnvio(quien.companyId, on, nombre)).frase); setVuelta((v) => v + 1) }
    catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  async function via(v: 'gmail' | 'resend') {
    setOcupado(true); setHecho(null); setFallo(null)
    try { setHecho((await cambiarViaEnvio(quien.companyId, v, nombre)).frase); setVuelta((x) => x + 1) }
    catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  async function guardar() {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      // El borrador tal cual se guarda vacío: así, si Sumied lo mejora, la empresa lo recibe.
      const r = await guardarTextoEnvio(quien.companyId, {
        asunto: asunto.trim() === ASUNTO_BORRADOR ? '' : asunto, cuerpo: cuerpo.trim() === CUERPO_BORRADOR ? '' : cuerpo, remitente, responderA: responder,
      }, nombre)
      setHecho(r.frase); setVuelta((v) => v + 1)
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }

  async function guardarLaFirma() {
    setOcupado(true); setHecho(null); setFallo(null)
    try {
      const campos = { activa: firma.activa, nombre: firma.nombre, empresa: firma.empresa, lema: firma.lema, direccion: firma.direccion, telefonos: firma.telefonos, correo: firma.correo, aviso: firma.aviso }
      setHecho((await guardarFirma(quien.companyId, campos, logoNuevo, nombre)).frase); setVuelta((v) => v + 1)
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }
  async function elegirLogo(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    const r = await leerLogo(f)
    if (typeof r === 'string') { setFallo(r); return }
    setFallo(null); setLogoNuevo(r)
  }
  const logoSrc = logoNuevo === null ? null : logoNuevo ? `data:${logoNuevo.tipo};base64,${logoNuevo.b64}` : firma.logoB64 ? `data:${firma.logoTipo ?? 'image/png'};base64,${firma.logoB64}` : null

  const on = a?.encendido === true
  const mala = marcaQueNoVale(asunto) ?? marcaQueNoVale(cuerpo)
  const previa = correoFacturaQbo({ asunto, cuerpo }, EJEMPLO, { ...firma, conLogo: logoSrc !== null }, logoSrc)
  return (
    <TarjetaApartado titulo="Envío de facturas a clientes" movil={movil} etiqueta="Envío de facturas">
      <section aria-label="Envío de facturas" data-prueba="envio-facturas-ajuste">
        <p className="cx-ayuda" style={{ margin: 0 }} data-prueba="envio-facturas-estado">
          {on
            ? <>Encendido{a?.encendidoAt ? ` desde el ${fechaLarga(a.encendidoAt.slice(0, 10))}` : ''}{a?.encendidoPor ? ` (${a.encendidoPor})` : ''}: desde «Facturar el mes › Enviar las facturas» se envía cada factura emitida a su cliente.</>
            : <>Apagado: no se puede enviar ninguna factura a los clientes. Al encenderlo, se envían desde «Facturar el mes › Enviar las facturas», siempre con una confirmación antes.</>}
        </p>
        <div style={{ marginTop: 10 }}>
          {on
            ? <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => { void cambiar(false) }}>Apagar el envío</button>
            : <button type="button" className="cx-boton" disabled={ocupado} onClick={() => { void cambiar(true) }}>Encender el envío</button>}
        </div>

        <EnvioAutomatico key={quien.companyId} companyId={quien.companyId} envioEncendido={on} />

        <h3 style={{ margin: '18px 0 8px', fontSize: 16 }}>Por dónde salen</h3>
        {a && a.via === 'gmail' && <EnvioPorGmail companyId={quien.companyId} a={a} quien={nombre} alCambiar={() => setVuelta((v) => v + 1)} />}
        {a && a.via === 'resend' && (
          <p className="cx-ayuda" style={{ margin: 0 }} data-prueba="envio-por-sumied">
            Por el servicio de correo de Sumied: {a.remitente ? <>salen desde <strong>{a.remitente}</strong> (su dominio tiene que estar verificado)</> : <>salen desde facturas@sumied.com con el nombre de la empresa</>}.
          </p>
        )}
        <p className="r23s-otra" data-prueba="envio-via">
          {a?.via === 'resend'
            ? <>¿La empresa tiene Gmail? <button type="button" className="r23i-enlace" disabled={ocupado} onClick={() => { void via('gmail') }}>Enviar desde el Gmail de la empresa</button></>
            : <>¿Sin Google? <button type="button" className="r23i-enlace" disabled={ocupado} onClick={() => { void via('resend') }}>Enviar por el servicio de correo de Sumied</button></>}
        </p>

        <h3 style={{ margin: '18px 0 6px', fontSize: 16 }}>El correo que recibe el cliente</h3>
        <p className="cx-ayuda" style={{ margin: '0 0 8px' }}>Puedes usar {'{cliente}'}, {'{numero}'}, {'{mes}'}, {'{empresa}'}, {'{emisor}'} (quién factura, con su NIF), {'{marca}'} (el nombre del remitente, el que reconoce el cliente), {'{servicios}'} y {'{cobro}'} (cómo se le cobró): se cambian por los de cada factura. Si una factura no tiene servicios o cobro, ese párrafo no sale.</p>
        <div style={{ display: 'grid', gridTemplateColumns: movil ? '1fr' : '1fr 1fr', gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="cx-campo"><label htmlFor="r23i-asunto">Asunto</label>
              <input id="r23i-asunto" className="cx-input" type="text" value={asunto} maxLength={200} onChange={(e) => setAsunto(e.target.value)} disabled={ocupado} data-prueba="envio-asunto" /></div>
            <div className="cx-campo"><label htmlFor="r23i-cuerpo">Texto</label>
              <textarea id="r23i-cuerpo" className="cx-input" value={cuerpo} rows={9} maxLength={4000} onChange={(e) => setCuerpo(e.target.value)} disabled={ocupado} data-prueba="envio-cuerpo" /></div>
            {a?.via === 'resend' && <div className="cx-campo"><label htmlFor="r23i-remitente">Remitente propio (vacío: sale de facturas@sumied.com con el nombre de la empresa)</label>
              <input id="r23i-remitente" className="cx-input" type="email" value={remitente} onChange={(e) => setRemitente(e.target.value)} disabled={ocupado} placeholder="facturas@tudominio.es" /></div>}
            <div className="cx-campo"><label htmlFor="r23i-responder">{a?.via === 'resend' ? 'Las respuestas van a (vacío: el correo de la empresa)' : 'Las respuestas van a (vacío: la misma dirección desde la que salen)'}</label>
              <input id="r23i-responder" className="cx-input" type="email" value={responder} onChange={(e) => setResponder(e.target.value)} disabled={ocupado} /></div>
            {mala !== null && <p className="cx-ayuda cxt-ambar" role="note">«{'{'}{mala}{'}'}» no se puede rellenar: usa {'{cliente}'}, {'{numero}'}, {'{mes}'}, {'{empresa}'}, {'{emisor}'}, {'{marca}'}, {'{servicios}'} o {'{cobro}'}.</p>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="cx-boton" disabled={ocupado || mala !== null} onClick={() => { void guardar() }}>Guardar el texto</button>
              <button type="button" className="cx-boton-sec" disabled={ocupado} onClick={() => { setAsunto(ASUNTO_BORRADOR); setCuerpo(CUERPO_BORRADOR) }}>Volver al texto de Sumied</button>
            </div>
          </div>
          <div aria-label="Vista previa del correo" data-prueba="envio-previa-ajuste" style={{ border: '1px solid var(--s-borde-decorativo, #E6EAF0)', borderRadius: 10, padding: 14 }}>
            <p className="cx-ayuda" style={{ margin: '0 0 6px' }}>Así se verá, con una factura de ejemplo:</p>
            <p style={{ margin: '0 0 8px', fontWeight: 600 }}>{previa.asunto}</p>
            {/* El HTML sale de correoFacturaQbo, que escapa todo lo que escribe la empresa. */}
            <div data-prueba="envio-previa-html" dangerouslySetInnerHTML={{ __html: previa.html }} />
            <p className="cx-ayuda" style={{ margin: '8px 0 0' }}>Adjunto: la factura en PDF, la misma que se emitió.</p>
          </div>
        </div>
        <h3 style={{ margin: '18px 0 6px', fontSize: 16 }}>La firma con logo</h3>
        <p className="cx-ayuda" style={{ margin: '0 0 8px' }}>Va debajo del texto. Se ve a la derecha, en la vista previa, antes de guardar.</p>
        <FirmaCorreoCampos f={firma} cambiar={(x) => setFirma((p) => ({ ...p, ...x }))} logoSrc={logoSrc} alElegirLogo={(e) => { void elegirLogo(e) }}
          alQuitarLogo={() => setLogoNuevo(null)} ocupado={ocupado} movil={movil} />
        <div style={{ marginTop: 8 }}><button type="button" className="cx-boton" disabled={ocupado} onClick={() => { void guardarLaFirma() }} data-prueba="firma-guardar">Guardar la firma</button></div>
        {error && <p className="cx-ayuda cxt-ambar" role="note">No he podido leer el envío de facturas: {error}</p>}
        <Resultado hecho={hecho} fallo={fallo} />
      </section>
    </TarjetaApartado>
  )
}
