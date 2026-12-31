// src/modules/conta/estimacion/CorregirRecibida.tsx
//
// AUT2 (27/12) · «Corregir los datos» de una recibida de un autónomo de libros: el proveedor, el número, la fecha y los importes que
// Sumied leyó del PDF, con el PDF al lado. Son los mismos bloques y las mismas funciones que la ficha de siempre
// (RevisarFacturaPage), sin lo que es de un plan general: ni cuentas, ni asiento, ni validar. Se guarda y se vuelve a la
// pantalla del libro, que es donde entra en los libros. Lo ya guardado en el libro no se corrige aquí: antes se borra de él,
// porque puede estar en un trimestre presentado.

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Boton } from '@/modules/conta/diseno'
import { DocumentoFicha, Ficha } from '@/modules/conta/diseno/plantillas'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { conSigno, esAbono, sinSigno } from '@/modules/conta/documentos/abono'
import { BloqueImportesIva, BloqueProveedorFactura } from '@/modules/conta/documentos/FichaRecibidaBloques'
import { borradorDe, cambiosParaLaBase, totalesDe, type BorradorFicha } from '@/modules/conta/documentos/fichaRecibida'
import { PapelPdf } from '@/modules/conta/documentos/PapelPdf'
import { NoEsFactura } from '@/modules/conta/documentos/RevisarFacturaPage'
import { comoExistentes, fraseAltaEnFactura, fraseUsadoEnFactura } from '@/modules/conta/lib/altaProveedor'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { useLeer } from '@/modules/conta/libros/contexto'
import { EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { refrescarCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { FormularioAltaProveedor } from '@/modules/conta/proveedor/NuevoProveedorDialogo'
import { descartarFactura, guardarCambiosRecibida, leerFactura, leerFichaRecibida, proveedoresDeLaCuenta, recuperarFactura, urlDelPapel } from '@/modules/conta/services/documentosService'
import { leerGruposPuestos } from '@/modules/conta/services/estimacionService'
import { tiposDeIvaRecibida } from '@/modules/conta/services/recibidaAManoService'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { ABRIR, rutaRecibidaDelLibro } from './unaSolaPantalla'

const CAMPOS = ['proveedorId', 'numero', 'fecha', 'iva', 'retencion', 'recargo'] as const
const sinCambio = () => undefined

export default function CorregirRecibida({ id }: { id: string }) {
  const navegar = useNavigate()
  const { accountId, userId, userName } = useCuentaConta()
  const leido = useLeer(accountId ? async () => {
    const laFactura = leerFactura(id)
    const [cruda, ficha, proveedores, tipos] = await Promise.all([laFactura, leerFichaRecibida(accountId, id), laFactura.then((c) => proveedoresDeLaCuenta(accountId, c.company_id)), tiposDeIvaRecibida(accountId)])
    const [papel, puestos] = await Promise.all([urlDelPapel(cruda, ficha.lectura?.ruta ?? null).catch(() => null),
      cruda.company_id ? leerGruposPuestos(accountId, cruda.company_id, 'recibida', [id]) : Promise.resolve(new Map())])
    return { cruda, ficha, proveedores, tipos, papel, guardada: puestos.has(id) }
  } : null, `${accountId}:${id}:corregir-recibida`)
  const d = leido.datos
  const abono = !!d && esAbono(d.cruda)
  const original = useMemo<BorradorFicha | null>(() => {
    if (!d) return null
    const f = sinSigno(d.cruda)
    return borradorDe({
      proveedorId: f.proveedor?.id ?? null, numero: f.numero, fecha: f.fecha, vence: f.vence, retencion: f.retencion, retencionBase: d.ficha.retencionBase ?? null, recargo: f.recargo,
      gasto: null, local: null, formaPago: null, pagada: false, tipos: f.tipos, lineas: f.lineas, base: f.base, cuota: f.cuota,
    })
  }, [d])
  const [tocado, setTocado] = useState<Partial<BorradorFicha>>({})
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [alta, setAlta] = useState(false)
  const [avisoAlta, setAvisoAlta] = useState<string | null>(null)
  const [noEs, setNoEs] = useState(false)

  if (leido.error) return <ErrorConReintento mensaje={leido.error} reintentar={leido.recargar} />
  if (!d || !original || !accountId) return <TarjetaCargando />

  const f = d.cruda
  const b: BorradorFicha = { ...original, ...tocado }
  const cambiados = CAMPOS.filter((c) => JSON.stringify(b[c]) !== JSON.stringify(original[c]))
  const poner = (c: Partial<BorradorFicha>) => { setTocado((x) => ({ ...x, ...c })); setFallo(null) }
  const alLibro = (aviso?: string, fecha: string | null = f.fecha) => navegar(rutaRecibidaDelLibro(id, fecha, hoyEnMadrid()), { replace: true, state: aviso ? { aviso } : ABRIR })
  const elegido = d.proveedores.find((p) => p.id === b.proveedorId)
  const deLaLectura = [f.propuesto?.nombre, f.propuesto?.nif].filter(Boolean).join(' · ')
  const soloLectura = d.guardada || f.estado === 'descartada'

  async function guardar() {
    if (!cambiados.length) { alLibro(); return }
    if (!b.fecha) { setFallo('Falta la fecha de la factura. No he guardado nada.'); return }
    setOcupado(true); setFallo(null)
    try {
      const mismaRetencion = !!b.retencion && !!original!.retencion && b.retencion.tipo === original!.retencion.tipo
      const cambios = cambiosParaLaBase(b, cambiados, { retencionTipoId: mismaRetencion ? d!.ficha.retencionId ?? null : null })
      const r = await guardarCambiosRecibida(f, abono ? conSigno(cambios) : cambios, { quien: userName, nombres: { proveedor: elegido?.nombre } })
      refrescarCuentasMenu()
      if (r.fallos.length) { setFallo(`No se ha guardado: ${r.fallos.map((x) => `${x.etiqueta}: ${x.porque}`).join(' · ')}`); return }
      setTocado({}); leido.recargar()
      alLibro(`${r.texto ?? `Guardado: ${r.hechos.join(' · ')}.`} Ya puedes guardarla en el libro.`, b.fecha)
    } catch (e) { setFallo(`No se ha guardado: ${e instanceof Error ? e.message : String(e)}`) } finally { setOcupado(false) }
  }
  async function descartar(motivo: string) {
    setFallo(null)
    try {
      await descartarFactura(id, motivo, userName)
      refrescarCuentasMenu()
      setNoEs(false); setTocado({}); leido.recargar()
    } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) }
  }
  async function recuperar() {
    setOcupado(true); setFallo(null)
    try { await recuperarFactura(id, userName); refrescarCuentasMenu(); leido.recargar() } catch (e) { setFallo(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }

  const datos = (
    <form className="cxf-a-mano-form" noValidate onSubmit={(e) => { e.preventDefault(); void guardar() }}>
      {d.guardada && <p className="s-aviso-lista" data-tono="duda">Ya está guardada en el libro de gastos. Para corregirla, bórrala antes del libro: vuelve a ser una propuesta y la factura no se pierde.</p>}
      {f.estado === 'descartada' && (
        <p className="s-aviso-lista" data-tono="duda" data-prueba="descartada">Descartada: no es una factura y no entra en el libro.{' '}
          <button type="button" className="s-boton s-boton-enlace" disabled={ocupado} onClick={() => void recuperar()}>Deshacerlo</button></p>
      )}
      <BloqueProveedorFactura proveedorId={b.proveedorId} numero={b.numero} fecha={b.fecha} proveedores={d.proveedores} alCambiar={poner} cambioDe={sinCambio} deshacer={sinCambio} soloLectura={soloLectura}
        motivoProveedor={elegido?.nif ? `NIF ${elegido.nif}, de su ficha` : deLaLectura ? `En el documento: ${deLaLectura}` : undefined}
        altaProveedor={!b.proveedorId && !alta && !soloLectura ? <button type="button" className="s-boton s-boton-enlace" onClick={() => setAlta(true)}>+ Dar de alta un proveedor</button> : undefined}
        debajo={<>
          {alta && (
            <div className="cxf-alta">
              <FormularioAltaProveedor accountId={accountId} empresaId={d.cruda.company_id ?? null} otros={comoExistentes(d.proveedores)} nombreInicial={f.propuesto?.nombre} nifInicial={f.propuesto?.nif} sinForm
                textoCrear="Darlo de alta y elegirlo" alCancelar={() => setAlta(false)}
                alCrear={(p) => { setAlta(false); poner({ proveedorId: p.id }); setAvisoAlta(fraseAltaEnFactura(p.name)); leido.recargar() }}
                alUsar={(p) => { setAlta(false); poner({ proveedorId: p.id }); setAvisoAlta(fraseUsadoEnFactura(p.name)) }} />
            </div>
          )}
          {avisoAlta && <p className="s-aviso-lista" data-tono="ok" role="status">{avisoAlta}</p>}
        </>} />
      <BloqueImportesIva iva={b.iva} retencion={b.retencion} recargo={b.recargo} tipos={d.tipos} totales={totalesDe(b)} fuente="factura" abono={abono} pdf={null}
        alCambiar={poner} cambioDe={sinCambio} deshacer={sinCambio} soloLectura={soloLectura} />
      {fallo && <p className="s-fallo" role="alert">{fallo}</p>}
      <div className="s-pie">
        {!soloLectura && <Boton variante="secundario" onClick={() => setNoEs(true)}>No es una factura</Boton>}
        <Boton variante="secundario" onClick={() => alLibro()}>Volver al libro</Boton>
        {!soloLectura && <Boton variante="principal" type="submit" disabled={ocupado || !cambiados.length}>{ocupado ? 'Guardando…' : 'Guardar los cambios'}</Boton>}
      </div>
    </form>
  )
  const nombrePapel = f.llegada?.archivo ?? 'El documento'
  const foto = /^image\//.test(f.llegada?.tipo ?? '') || /\.(jpe?g|png|webp)$/i.test(f.llegada?.ruta ?? f.papel ?? '')
  const documento = (
    <DocumentoFicha titulo={d.papel ? nombrePapel : 'Sin PDF'} oculto={false} alOcultar={sinCambio}>
      {d.papel ? foto ? <img src={d.papel} alt="La factura" /> : <PapelPdf url={d.papel} titulo="La factura" /> : <p className="s-apoyo">Esta factura no tiene PDF en Sumied.</p>}
    </DocumentoFicha>
  )
  return (
    <div className="s-pagina" data-prueba="corregir-recibida">
      <EncabezadoPagina titulo="Corregir los datos de la factura" migasExtra={[{ etiqueta: 'Corregir los datos' }]}
        frase="Lo que Sumied leyó del PDF, por si algo no es así. Después la guardas en el libro como siempre." />
      <Ficha datos={datos} documento={documento} usuario={userId} reglaAnchos />
      {noEs && <NoEsFactura inicial="" alCerrar={() => setNoEs(false)} alDescartar={descartar} fallo={fallo} />}
    </div>
  )
}
