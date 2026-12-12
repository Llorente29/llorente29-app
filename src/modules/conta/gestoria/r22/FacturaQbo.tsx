// src/modules/conta/gestoria/r22/FacturaQbo.tsx
//
// R22c · La factura de QBO en HTML, fiel a la maqueta aprobada (28/11) y gemela del PDF (_shared/facturaQboPdf.ts): los
// mismos datos (DatosFacturaQbo), las mismas medidas (la hoja de 794 px) y los mismos textos. Solo la factura del
// cliente: lo que tiene que mirar el revisor (el concepto de Cegid, la serie, el texto de GoCardless, los avisos) va
// FUERA, en el panel de al lado (RevisarFacturas.tsx). Pinta, no lee nada.
// R22e · Los suplidos, como el PDF: cada uno en su línea «Suplidos · <qué es>» con «Sin IVA…» debajo, después de las
// líneas con IVA, y la fila «Suplidos» en los totales, entre el IVA y el total.

import { eurQbo, fechaCorta, fraseDelPeriodo, importeDeFila, MAX_TRABAJADORES_EN_LINEA, precioQbo, QBO_PDF, suplidosDe, textoDeFila, type DatosFacturaQbo, type FilaQbo } from '../../../../../supabase/functions/_shared/facturaQboPdf'

const cant = (x: number) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(x)
const pct = (x: number) => `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(x)} %`

function Nombre({ f }: { f: { nombre: string; mes: string | null } }) {
  const { negrita, resto } = textoDeFila(f)
  return <><span className="fq-negrita" data-prueba="servicio">{negrita}</span>{resto}</>
}

type Grupo = Extract<FilaQbo, { tipo: 'grupo' }>

export function FacturaQbo({ d, etiqueta }: { d: DatosFacturaQbo; etiqueta: string }) {
  const aparte = d.filas.filter((f): f is Grupo => f.tipo === 'grupo' && f.trabajadores.length > MAX_TRABAJADORES_EN_LINEA)
  const paginas = 1 + aparte.length
  const pie = (p: number) => (
    <footer className="fq-pie" data-prueba="pie">
      <div>{d.emisor.nombre} · NIF {d.emisor.nif}{d.pie.registro ? ` · ${d.pie.registro}` : ''}</div>
      {d.pie.datos && <div>{d.pie.datos}</div>}
      <div className="fq-derecha">Página {p} de {paginas}</div>
    </footer>
  )
  return (
    <div className="fq-hojas">
      <article className="fq-hoja" data-prueba="factura" aria-label={etiqueta}>
        <header className="fq-cabeza">
          {d.emisor.logo
            ? <img className="fq-logo" data-prueba="logo" src={`data:image/${d.emisor.logo.formato === 'PNG' ? 'png' : 'jpeg'};base64,${d.emisor.logo.base64}`} alt={`Logo de ${d.emisor.nombre}`} />
            : <span />}
          <div className="fq-titulo">
            <div className="fq-factura">{d.simplificada ? QBO_PDF.simplificada : QBO_PDF.factura}</div>
            <div className="fq-numero" data-prueba="numero-factura">Nº {d.numero ?? QBO_PDF.sinNumero}</div>
            <div className="fq-apoyo" data-prueba="fecha-factura">Fecha: {d.fecha ? fechaCorta(d.fecha) : QBO_PDF.sinFecha}</div>
            {d.periodo && <div className="fq-apoyo" data-prueba="periodo-factura">{fraseDelPeriodo(d.periodo)}</div>}
          </div>
        </header>

        <div className="fq-partes">
          <div className="fq-emisor">
            <div className="fq-nombre">{d.emisor.nombre}</div>
            <div>NIF {d.emisor.nif}</div>
            {d.emisor.direccion.map((l) => <div key={l}>{l}</div>)}
            {d.emisor.contacto && <div>{d.emisor.contacto}</div>}
          </div>
          {/* R23u · Una simplificada no lleva destinatario: sin el recuadro del cliente, como su PDF. */}
          {!d.simplificada && (
            <div className="fq-cliente">
              <div className="fq-etiqueta">{QBO_PDF.cliente}</div>
              <div className="fq-nombre" data-prueba="cliente">{d.cliente.nombre}</div>
              {d.cliente.nif && <div>NIF {d.cliente.nif}</div>}
              {d.cliente.direccion.map((l) => <div key={l}>{l}</div>)}
              {d.cliente.codigo != null && <div className="fq-apoyo">Código cliente {d.cliente.codigo}</div>}
            </div>
          )}
        </div>

        <div className="fq-tabla" role="table" aria-label="Líneas de la factura">
          <div className="fq-fila fq-cabecera" role="row"><div>Concepto</div><div className="fq-num">Cant.</div><div className="fq-num">Precio</div><div className="fq-num">Importe</div></div>
          {d.filas.map((f, i) => {
            if (f.tipo === 'linea') {
              return (
                <div key={i} className="fq-fila fq-linea" role="row" data-prueba="linea">
                  <div><Nombre f={f} />{f.explicacion && <div className="fq-explica">{f.explicacion}</div>}</div>
                  <div className="fq-num">{cant(f.cantidad)}</div><div className="fq-num">{precioQbo(f.precioCent)}</div><div className="fq-num" data-prueba="importe">{eurQbo(f.importeCent)}</div>
                </div>
              )
            }
            const enHoja = f.trabajadores.length > MAX_TRABAJADORES_EN_LINEA
            return (
              <div key={i} className="fq-bloque" data-prueba="grupo">
                <div className={`fq-fila fq-grupo${enHoja ? ' fq-grupo-aparte' : ''}`} role="row">
                  <div><Nombre f={f} />{f.explicacion && <div className="fq-explica">{f.explicacion}</div>}
                    {enHoja && <div className="fq-explica fq-sangria">{QBO_PDF.aparte(f.trabajadores.length)}</div>}</div>
                  <div className="fq-num">{enHoja ? cant(f.trabajadores.length) : ''}</div><div className="fq-num" /><div className="fq-num">{enHoja ? eurQbo(importeDeFila(f)) : ''}</div>
                </div>
                {!enHoja && f.trabajadores.map((t, k) => (
                  <div key={k} className={`fq-fila fq-trabajador${k === f.trabajadores.length - 1 ? ' fq-ultimo' : ''}`} role="row" data-prueba="trabajador">
                    <div className="fq-sangria">{t.nombre}</div>
                    <div className="fq-num">{cant(t.cantidad)}</div><div className="fq-num">{precioQbo(t.precioCent)}</div><div className="fq-num">{eurQbo(t.importeCent)}</div>
                  </div>
                ))}
              </div>
            )
          })}
          {(d.suplidos ?? []).map((x, i) => (
            <div key={`s${i}`} className="fq-fila fq-linea fq-suplido" role="row" data-prueba="linea-suplido">
              <div><Nombre f={{ nombre: QBO_PDF.suplidos, mes: x.frase }} /><div className="fq-explica">{QBO_PDF.sinIva}</div></div>
              <div className="fq-num">{cant(1)}</div><div className="fq-num">{eurQbo(x.cent)}</div><div className="fq-num" data-prueba="importe-suplido">{eurQbo(x.cent)}</div>
            </div>
          ))}
        </div>

        <div className="fq-abajo">
          <div className="fq-pago" data-prueba="forma-de-pago">
            <div className="fq-etiqueta">{QBO_PDF.formaDePago}</div>
            <div>{d.pago.forma}</div>
            {d.pago.detalle && <div className="fq-apoyo fq-cifras" data-prueba="iban">{d.pago.detalle}</div>}
          </div>
          <div className="fq-totales">
            <div><span>Base imponible</span><span data-prueba="base">{eurQbo(d.baseCent)}</span></div>
            {d.porTipo.map((t) => <div key={t.tipo}><span>IVA {pct(t.tipo)}</span><span data-prueba="iva">{eurQbo(t.ivaCent)}</span></div>)}
            {d.retencion?.cent ? <div><span>Retención IRPF {pct(d.retencion.pct)}</span><span data-prueba="retencion">−{eurQbo(d.retencion.cent)}</span></div> : null}
            {d.suplidos?.length ? <div><span>{QBO_PDF.suplidos}</span><span data-prueba="suplidos">{eurQbo(suplidosDe(d))}</span></div> : null}
            <div className="fq-total"><span>Total</span><span data-prueba="total-factura">{eurQbo(d.totalCent)}</span></div>
            {d.pagado && <>
              <div className="fq-apoyo" data-prueba="pagado"><span>Pagado el {fechaCorta(d.pagado.fecha)}</span><span>−{eurQbo(d.pagado.cent)}</span></div>
              <div className="fq-pendiente" data-prueba="pendiente"><span>{QBO_PDF.pendiente}</span><span>{eurQbo(d.totalCent - d.pagado.cent)}</span></div>
            </>}
          </div>
        </div>
        <div className="fq-hueco" />
        {pie(1)}
      </article>
      {aparte.map((g, k) => (
        <article key={k} className="fq-hoja" data-prueba="hoja-aparte" aria-label={`${etiqueta}: hoja aparte`}>
          <div className="fq-aparte-titulo"><Nombre f={g} /></div>
          <div className="fq-apoyo">{d.cliente.nombre} · los {g.trabajadores.length} trabajadores de esta línea</div>
          <div className="fq-tabla">
            <div className="fq-fila fq-cabecera"><div>Concepto</div><div className="fq-num">Cant.</div><div className="fq-num">Precio</div><div className="fq-num">Importe</div></div>
            {g.trabajadores.map((t, i) => (
              <div key={i} className="fq-fila fq-trabajador"><div>{t.nombre}</div><div className="fq-num">{cant(t.cantidad)}</div><div className="fq-num">{precioQbo(t.precioCent)}</div><div className="fq-num">{eurQbo(t.importeCent)}</div></div>
            ))}
          </div>
          <div className="fq-hueco" />
          {pie(k + 2)}
        </article>
      ))}
    </div>
  )
}
