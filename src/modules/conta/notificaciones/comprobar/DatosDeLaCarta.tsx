// src/modules/conta/notificaciones/comprobar/DatosDeLaCarta.tsx
//
// CMP1 · Corregir o poner a mano lo que dice la carta, para poder comprobarla. Lo leído por Sumied no se pierde: se puede volver a ello.
import { useState } from 'react'
import { Boton, Campo, Importe, Selector, Texto } from '@/modules/conta/diseno'
import { importeDeTexto, textoDeImporte } from '@/modules/conta/diseno/valores'
import { periodosDe, type Clase, type DatosCarta, type ImporteCarta } from './modelo'

const enTexto = (n: number | null | undefined) => (n === null || n === undefined ? '' : textoDeImporte(Number(n)))
interface Linea { concepto: string; casilla: string; periodo: string; declarado: string; comprobado: string; resto: ImporteCarta }
const linea = (i: ImporteCarta): Linea => ({ concepto: i.concepto ?? '', casilla: i.casilla ?? '', periodo: i.periodo ?? '', declarado: enTexto(i.declarado), comprobado: enTexto(i.comprobado), resto: i })
export function DatosDeLaCarta({ inicial, clase: claseInicial, corregido, ocupado, guardar, cerrar }: {
  inicial: DatosCarta; clase: Clase | null; corregido: boolean; ocupado: boolean; guardar: (d: DatosCarta | null) => void; cerrar: () => void
}) {
  const e = inicial.embargo
  const [clase, setClase] = useState<Clase>(claseInicial ?? 'creditos')
  const [modelo, setModelo] = useState(inicial.modelo ?? ''), [ejercicio, setEjercicio] = useState(String(inicial.ejercicio ?? '')), [periodos, setPeriodos] = useState((inicial.periodos ?? []).join(', '))
  const [lineas, setLineas] = useState<Linea[]>(() => (inicial.importes?.length ? inicial.importes : [{}]).map(linea))
  const [deudor, setDeudor] = useState(e?.deudor ?? ''), [nif, setNif] = useState(e?.deudor_nif ?? ''), [importe, setImporte] = useState(enTexto(e?.importe)), [liquido, setLiquido] = useState(enTexto(inicial.liquido))
  const lista = periodosDe(periodos)
  const malImporte = (t: string) => (t.trim() && importeDeTexto(t) === null ? 'No es un importe.' : null)
  const vale = clase === 'liquidacion'
    ? /^\d{3}$/.test(modelo.trim()) && /^\d{4}$/.test(ejercicio.trim()) && !!lista && lineas.every((l) => !malImporte(l.declarado) && !malImporte(l.comprobado) && (!l.periodo.trim() || periodosDe(l.periodo)?.length === 1))
    : !!nif.trim() && !malImporte(importe) && !malImporte(liquido)
  const cambiar = (i: number, v: Partial<Linea>) => setLineas((x) => x.map((l, j) => (j === i ? { ...l, ...v } : l)))
  const enviar = () => guardar(clase === 'liquidacion'
    ? { ...inicial, clase, modelo: modelo.trim(), ejercicio: ejercicio.trim(), periodos: lista!,
      importes: lineas.filter((l) => l.concepto.trim() || l.casilla.trim() || l.declarado.trim() || l.comprobado.trim()).map((l) => ({ ...l.resto, concepto: l.concepto.trim() || null, casilla: l.casilla.trim() || null,
        periodo: l.periodo.trim().toUpperCase() || null, declarado: importeDeTexto(l.declarado), comprobado: importeDeTexto(l.comprobado) })) }
    : { ...inicial, clase, liquido: clase === 'sueldo' ? importeDeTexto(liquido) : null,
      embargo: { ...e, que: clase, deudor: deudor.trim() || null, deudor_nif: nif.trim().toUpperCase(), importe: importeDeTexto(importe) } })

  return (
    <>
      <Campo etiqueta="Qué hay que comprobar">{(p) => <Selector {...p} valor={clase} alCambiar={(v) => setClase(v as Clase)}
        opciones={[{ valor: 'liquidacion', texto: 'Lo que liquida Hacienda' }, { valor: 'creditos', texto: 'El embargo de un proveedor' }, { valor: 'sueldo', texto: 'El embargo de un sueldo' }]} />}</Campo>
      {clase === 'liquidacion' ? <>
        <div className="nbz-fila">
          <Campo etiqueta="Modelo">{(p) => <Texto {...p} valor={modelo} alCambiar={setModelo} inputMode="numeric" placeholder="303" />}</Campo>
          <Campo etiqueta="Ejercicio">{(p) => <Texto {...p} valor={ejercicio} alCambiar={setEjercicio} inputMode="numeric" placeholder="2026" />}</Campo>
        </div>
        <Campo etiqueta="Periodos" ayuda="1T a 4T, 01 a 12, o 0A para el año." error={lista ? null : 'Escríbelos así: «1T, 2T».'}>{(p) => <Texto {...p} valor={periodos} alCambiar={setPeriodos} />}</Campo>
        {lineas.map((l, i) => (
          <div className="cmp-importe" key={i} role="group" aria-label={`Importe ${i + 1}`}>
            <Campo etiqueta="Concepto">{(p) => <Texto {...p} valor={l.concepto} alCambiar={(v) => cambiar(i, { concepto: v })} />}</Campo>
            <div className="nbz-fila">
              <Campo etiqueta="Casilla">{(p) => <Texto {...p} valor={l.casilla} alCambiar={(v) => cambiar(i, { casilla: v })} />}</Campo>
              <Campo etiqueta="Periodo">{(p) => <Texto {...p} valor={l.periodo} alCambiar={(v) => cambiar(i, { periodo: v })} />}</Campo>
              <Campo etiqueta="Declarado, según la carta" error={malImporte(l.declarado)}>{(p) => <Importe {...p} valor={l.declarado} alCambiar={(v) => cambiar(i, { declarado: v })} />}</Campo>
              <Campo etiqueta="Lo que dice Hacienda" error={malImporte(l.comprobado)}>{(p) => <Importe {...p} valor={l.comprobado} alCambiar={(v) => cambiar(i, { comprobado: v })} />}</Campo>
            </div>
            {lineas.length > 1 && <div className="nbz-botones"><Boton variante="fantasma" onClick={() => setLineas((x) => x.filter((_, j) => j !== i))}>Quitar</Boton></div>}
          </div>))}
        <div className="nbz-botones"><Boton variante="enlace" onClick={() => setLineas((x) => [...x, linea({})])}>Añadir otro importe</Boton></div>
      </> : <>
        <div className="nbz-fila">
          <Campo etiqueta="NIF de a quién embargan">{(p) => <Texto {...p} valor={nif} alCambiar={setNif} autoComplete="off" />}</Campo>
          <Campo etiqueta="Nombre">{(p) => <Texto {...p} valor={deudor} alCambiar={setDeudor} autoComplete="off" />}</Campo>
          <Campo etiqueta="Importe que embargan" error={malImporte(importe)}>{(p) => <Importe {...p} valor={importe} alCambiar={setImporte} />}</Campo>
          {clase === 'sueldo' && <Campo etiqueta="Líquido del mes" ayuda="Vacío: el de su última nómina." error={malImporte(liquido)}>{(p) => <Importe {...p} valor={liquido} alCambiar={setLiquido} />}</Campo>}
        </div>
      </>}
      <div className="nbz-botones">
        <Boton variante="principal" disabled={ocupado || !vale} onClick={enviar}>Guardar los datos</Boton>
        <Boton variante="fantasma" onClick={cerrar}>Dejarlo como está</Boton>
        {corregido && <Boton variante="enlace" disabled={ocupado} onClick={() => guardar(null)}>Volver a lo leído</Boton>}
      </div>
    </>
  )
}
