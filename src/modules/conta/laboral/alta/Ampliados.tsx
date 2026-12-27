// src/modules/conta/laboral/alta/Ampliados.tsx
//
// Lo que Cegid también tiene y va plegado en cada bloque del alta (maqueta aprobada el 27/12: lo poco usado, plegado).
// Todo opcional. Se guarda con el alta (ALT1c); comunicarlo a la Seguridad Social o al SEPE llega con esos envíos.

import { useState } from 'react'
import { Trash2, UserRound } from 'lucide-react'
import { Boton, Campo, Fecha, Importe, Selector, Texto } from '@/modules/conta/diseno'
import { Plegado } from '../piezas/Piezas'
import { eurosExactos } from '@/modules/conta/lib/formato'
import { BONIFICACION_VACIA, CONCEPTO_VACIO, bancoDeIban, type Borrador, type Dia } from './altaForm'
import type { Catalogos, ConceptoDeCategoria } from './altaService'

export interface Props {
  b: Borrador
  cambiar: <K extends keyof Borrador>(k: K, v: Borrador[K]) => void
  errores: Record<string, string>
}

type ClaveTexto = { [K in keyof Borrador]: Borrador[K] extends string ? K : never }[keyof Borrador]
const SI_NO = [{ valor: '', texto: '—' }, { valor: 'si', texto: 'Sí' }, { valor: 'no', texto: 'No' }]
const lista = (xs: readonly (readonly [string, string])[]) => [{ valor: '', texto: '—' }, ...xs.map(([valor, texto]) => ({ valor, texto }))]
const VIAS = lista([['Calle', 'Calle'], ['Avenida', 'Avenida'], ['Plaza', 'Plaza'], ['Paseo', 'Paseo'], ['Camino', 'Camino'], ['Carretera', 'Carretera'], ['Otra', 'Otra']])
const DOCUMENTOS = lista([['nif', 'NIF'], ['nie', 'NIE'], ['pasaporte', 'Pasaporte']])
const CIVIL = lista([['soltero', 'Soltero o soltera'], ['casado', 'Casado o casada'], ['separado', 'Separado o separada'], ['viudo', 'Viudo o viuda']])
// Las letras de la tarifa de accidentes; sin elegir, la de la actividad de la empresa.
const OCUPACIONES_AT = [{ valor: '', texto: 'La de la empresa' }, ...([['a', 'Trabajos exclusivos de oficina'], ['b', 'Representantes de comercio'], ['d', 'Oficios de instalación, reparación y obra'],
  ['f', 'Conductor de camión de más de 3,5 t'], ['g', 'Personal de limpieza'], ['h', 'Vigilancia y seguridad']] as const).map(([v, t]) => ({ valor: v, texto: `${v} · ${t}` }))]
const CONTRATACION = lista([['normal', 'Normal'], ['interinidad', 'Interinidad'], ['relevo', 'Relevo'], ['otra', 'Otra']])
const CEUTA = [{ valor: '', texto: 'No' }, { valor: 'ceuta', texto: 'Ceuta' }, { valor: 'melilla', texto: 'Melilla' }, { valor: 'la_palma', texto: 'La Palma' }]

function Txt({ p, k, etiqueta, ayuda, inputMode }: { p: Props; k: ClaveTexto; etiqueta: string; ayuda?: string; inputMode?: 'numeric' | 'decimal' | 'tel' }) {
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda} error={p.errores[k] || undefined}>
      {(c) => <Texto {...c} valor={p.b[k] as string} alCambiar={(v) => p.cambiar(k, v as never)} inputMode={inputMode} data-prueba={`alta-${k}`} />}
    </Campo>
  )
}
function Sel({ p, k, etiqueta, opciones, ayuda }: { p: Props; k: ClaveTexto; etiqueta: string; opciones: { valor: string; texto: string }[]; ayuda?: string }) {
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda} error={p.errores[k] || undefined}>
      {(c) => <Selector {...c} valor={p.b[k] as string} alCambiar={(v) => p.cambiar(k, v as never)} opciones={opciones} data-prueba={`alta-${k}`} />}
    </Campo>
  )
}
function Dia_({ p, k, etiqueta, ayuda }: { p: Props; k: ClaveTexto; etiqueta: string; ayuda?: string }) {
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda} error={p.errores[k] || undefined}>
      {(c) => <Fecha {...c} valor={p.b[k] as string} alCambiar={(v) => p.cambiar(k, v as never)} data-prueba={`alta-${k}`} />}
    </Campo>
  )
}
const Fallo = ({ p, k }: { p: Props; k: string }) => (p.errores[k] ? <p className="s-aviso-lista" data-tono="falta" role="alert">{p.errores[k]}</p> : null)

/** Un apartado con algo mal se abre solo: si no, el aviso quedaría escondido. */
const conError = (p: Props, ...campos: string[]) => campos.some((c) => !!p.errores[c])

// ───────── Sus datos ─────────
/** La foto se guarda reducida (400 px): solo sirve de avatar. */
async function reducir(f: File): Promise<string> {
  const img = await createImageBitmap(f)
  const e = Math.min(1, 400 / Math.max(img.width, img.height))
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.round(img.width * e); lienzo.height = Math.round(img.height * e)
  lienzo.getContext('2d')!.drawImage(img, 0, 0, lienzo.width, lienzo.height)
  return lienzo.toDataURL('image/jpeg', 0.82)
}

function Foto({ p }: { p: Props }) {
  const [fallo, setFallo] = useState('')
  return (
    <div className="alta-foto">
      {p.b.foto ? <img src={p.b.foto} alt="Foto elegida" /> : <span aria-hidden="true"><UserRound size={28} /></span>}
      <label className="s-boton s-boton-secundario alta-foto-boton">
        {p.b.foto ? 'Cambiar la foto' : 'Poner su foto'}
        <input type="file" accept="image/*" data-prueba="alta-foto" onChange={(e) => {
          const f = e.target.files?.[0]; e.target.value = ''; setFallo('')
          if (f) void reducir(f).then((u) => p.cambiar('foto', u), () => setFallo('No se ha podido leer esa imagen. Prueba con un JPG o PNG.'))
        }} />
      </label>
      {p.b.foto && <Boton variante="fantasma" onClick={() => p.cambiar('foto', '')}><Trash2 size={16} aria-hidden="true" /> Quitar</Boton>}
      {(fallo || p.errores.foto) && <p className="s-aviso-lista" data-tono="falta" role="alert">{fallo || p.errores.foto}</p>}
    </div>
  )
}

export function DatosAmpliados(p: Props) {
  return (
    <div className="alta-plegados">
      <Plegado titulo="Domicilio por partes" resumen="Tipo de vía, número, escalera, piso, puerta y código de municipio." prueba="alta-mas-domicilio" abierto={conError(p, 'via', 'viaNumero', 'viaEscalera', 'viaPiso', 'viaPuerta', 'municipio')}>
        <div className="alta-g3">
          <Sel p={p} k="via" etiqueta="Tipo de vía" opciones={VIAS} />
          <Txt p={p} k="viaNumero" etiqueta="Número" />
          <Txt p={p} k="viaEscalera" etiqueta="Escalera" />
          <Txt p={p} k="viaPiso" etiqueta="Piso" />
          <Txt p={p} k="viaPuerta" etiqueta="Puerta" />
          <Txt p={p} k="municipio" etiqueta="Código de municipio" inputMode="numeric" />
        </div>
      </Plegado>
      <Plegado titulo="Nombre y documento" resumen="Apellidos por separado, tipo de documento, no residente y código del trabajador." prueba="alta-mas-nombre" abierto={conError(p, 'nombrePila', 'apellido1', 'apellido2', 'documentoTipo', 'noResidente', 'codigoTrabajador')}>
        <div className="alta-g3">
          <Txt p={p} k="nombrePila" etiqueta="Nombre" />
          <Txt p={p} k="apellido1" etiqueta="Primer apellido" />
          <Txt p={p} k="apellido2" etiqueta="Segundo apellido" />
          <Sel p={p} k="documentoTipo" etiqueta="Tipo de documento" opciones={DOCUMENTOS} />
          <Sel p={p} k="noResidente" etiqueta="No residente" opciones={SI_NO} />
          <Txt p={p} k="codigoTrabajador" etiqueta="Código del trabajador" ayuda="El que tiene en Cegid." />
        </div>
      </Plegado>
      <Plegado titulo="Otros datos personales" resumen="Teléfono fijo, estado civil, estudios, profesión, autónomo y foto." prueba="alta-mas-personales" abierto={conError(p, 'telefonoFijo', 'estadoCivil', 'estudios', 'profesion', 'autonomo', 'foto')}>
        <div className="alta-g3">
          <Txt p={p} k="telefonoFijo" etiqueta="Teléfono fijo" inputMode="tel" />
          <Sel p={p} k="estadoCivil" etiqueta="Estado civil" opciones={CIVIL} />
          <Txt p={p} k="estudios" etiqueta="Estudios" />
          <Txt p={p} k="profesion" etiqueta="Profesión" />
          <Sel p={p} k="autonomo" etiqueta="Trabajador autónomo" opciones={SI_NO} />
        </div>
        <Foto p={p} />
      </Plegado>
    </div>
  )
}

// ───────── Contrato ─────────
const GRUPOS_SEMANA = [{ titulo: 'Lunes a viernes', dias: [0, 1, 2, 3, 4] }, { titulo: 'Sábado', dias: [5] }, { titulo: 'Domingo', dias: [6] }]
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

function Horario({ p }: { p: Props }) {
  const filas = p.b.diaADia ? DIAS.map((titulo, i) => ({ titulo, dias: [i] })) : GRUPOS_SEMANA
  const poner = (dias: number[], campo: keyof Dia, v: string) => p.cambiar('semana', p.b.semana.map((d, i) => (dias.includes(i) ? { ...d, [campo]: v } : d)))
  const hora = (dias: number[], titulo: string, campo: keyof Dia, que: string) => (
    <input type="time" className="s-control" aria-label={`${titulo}, ${que}`} value={p.b.semana[dias[0]][campo]} onChange={(e) => poner(dias, campo, e.target.value)} data-prueba={`alta-horario-${dias[0] + 1}-${campo}`} />
  )
  // Agrupado solo se ve el lunes: con horas distintas escondería lo que se guarda
  const distintos = p.b.semana.slice(1, 5).some((d) => (['md', 'mh', 'td', 'th'] as const).some((c) => d[c] !== p.b.semana[0][c]))
  return (
    <div className="alta-horario">
      {filas.map(({ titulo, dias }) => (
        <div key={titulo} className="alta-horario-dia">
          <b>{titulo}</b>
          <span>Mañana {hora(dias, titulo, 'md', 'mañana desde')} a {hora(dias, titulo, 'mh', 'mañana hasta')}</span>
          <span>Tarde {hora(dias, titulo, 'td', 'tarde desde')} a {hora(dias, titulo, 'th', 'tarde hasta')}</span>
        </div>
      ))}
      <Boton variante="fantasma" onClick={() => p.cambiar('diaADia', !p.b.diaADia)} disabled={p.b.diaADia && distintos}>{p.b.diaADia ? 'Agrupar lunes a viernes' : 'Cambiar día a día'}</Boton>
      {p.b.diaADia && distintos && <small>No se pueden agrupar: de lunes a viernes hay horas distintas.</small>}
      <Fallo p={p} k="semana" />
    </div>
  )
}

export function ContratoAmpliado(p: Props & { catalogos: Catalogos | null | undefined }) {
  const bono = (i: number, x: Partial<Borrador['bonificaciones'][number]>) => p.cambiar('bonificaciones', p.b.bonificaciones.map((y, j) => (j === i ? { ...y, ...x } : y)))
  return (
    <div className="alta-plegados">
      <Plegado titulo="Cotización y situaciones especiales" resumen="Accidentes de trabajo, tipo de contratación, colectivo, pluriempleo, guarda legal y cotización especial." prueba="alta-mas-cotizacion" abierto={conError(p, 'ocupacionAt', 'tipoContratacion', 'colectivo', 'pluriempleo', 'guardaLegal', 'cotizacionEspecial', 'hijoAutonomo')}>
        <div className="alta-g3">
          <Sel p={p} k="ocupacionAt" etiqueta="Ocupación para accidentes (CNAE)" opciones={OCUPACIONES_AT} />
          <Sel p={p} k="tipoContratacion" etiqueta="Tipo de contratación" opciones={CONTRATACION} />
          <Sel p={p} k="colectivo" etiqueta="Colectivo" opciones={[{ valor: '', texto: 'Ninguno' }, ...(p.catalogos?.colectivos ?? []).map((c) => ({ valor: c.codigo, texto: `${c.codigo} · ${c.texto}` }))]} />
          <Sel p={p} k="pluriempleo" etiqueta="Pluriempleo" opciones={SI_NO} />
          <Sel p={p} k="guardaLegal" etiqueta="Guarda legal" opciones={SI_NO} />
          <Sel p={p} k="cotizacionEspecial" etiqueta="Cotización especial" opciones={SI_NO} />
          <Sel p={p} k="hijoAutonomo" etiqueta="Hijo de autónomo menor de 30" opciones={SI_NO} />
        </div>
      </Plegado>
      <Plegado titulo="Bonificaciones" resumen="Las que hagan falta, cada una con su fecha." prueba="alta-mas-bonificaciones" abierto={conError(p, 'bonificaciones')}>
        {p.b.bonificaciones.map((x, i) => (
          <div className="alta-familiar" key={i}>
            <Campo etiqueta={`Bonificación ${i + 1}`}>{(c) => <Texto {...c} valor={x.texto} alCambiar={(v) => bono(i, { texto: v })} data-prueba="alta-bonificacion" />}</Campo>
            <Campo etiqueta="Desde">{(c) => <Fecha {...c} valor={x.desde} alCambiar={(v) => bono(i, { desde: v })} />}</Campo>
            <Boton variante="fantasma" onClick={() => p.cambiar('bonificaciones', p.b.bonificaciones.filter((_, j) => j !== i))}><Trash2 size={16} aria-hidden="true" /> Quitar</Boton>
          </div>
        ))}
        <Boton onClick={() => p.cambiar('bonificaciones', [...p.b.bonificaciones, { ...BONIFICACION_VACIA }])} data-prueba="alta-bonificacion-anadir">Añadir {p.b.bonificaciones.length ? 'otra bonificación' : 'una bonificación'}</Boton>
        <Fallo p={p} k="bonificaciones" />
      </Plegado>
      <Plegado titulo="El contrato en el SEPE" resumen="Oficina de empleo, fechas de emisión y presentación, identificador y funciones." prueba="alta-mas-sepe" abierto={conError(p, 'oficinaEmpleo', 'sepeEmitido', 'sepePresentado', 'sepeIdentificador', 'funciones')}>
        <div className="alta-g3">
          <Txt p={p} k="oficinaEmpleo" etiqueta="Oficina de empleo" />
          <Dia_ p={p} k="sepeEmitido" etiqueta="Fecha de emisión" />
          <Dia_ p={p} k="sepePresentado" etiqueta="Fecha de presentación" />
          <Txt p={p} k="sepeIdentificador" etiqueta="Identificador del contrato" ayuda="El que da el SEPE." />
          <Txt p={p} k="funciones" etiqueta="Funciones" />
        </div>
      </Plegado>
      <Plegado titulo="Horario de cada día" resumen="Mañana y tarde, para el registro de horas." prueba="alta-mas-horario" abierto={conError(p, 'semana')}>
        <Horario p={p} />
      </Plegado>
    </div>
  )
}

// ───────── Puesto y salario ─────────
export function ConceptosDeCategoria({ tabla, categoria }: { tabla: ConceptoDeCategoria[]; categoria: string }) {
  const suyos = tabla.filter((x) => x.categoria === categoria.trim())
  if (suyos.length === 0) return <p className="alta-nota">{categoria.trim() ? 'Su categoría no tiene conceptos en las tablas del convenio.' : 'Los de su categoría salen al elegirla.'}</p>
  return (
    <ul className="alta-conceptos" data-prueba="alta-conceptos-categoria">
      {suyos.map((x) => <li key={x.concepto}><span>{x.concepto}</span><b>{x.nombre}</b><em>{x.importe === null ? '' : eurosExactos(x.importe)}</em></li>)}
    </ul>
  )
}

export function PuestoAmpliado(p: Props & { tabla: ConceptoDeCategoria[] }) {
  const concepto = (i: number, x: Partial<Borrador['conceptos'][number]>) => p.cambiar('conceptos', p.b.conceptos.map((y, j) => (j === i ? { ...y, ...x } : y)))
  return (
    <div className="alta-plegados">
      <Plegado titulo="Conceptos de la nómina" resumen="Los de su categoría y los suyos, además del salario." prueba="alta-mas-conceptos" abierto={conError(p, 'conceptos')}>
        <b>De su categoría</b>
        <ConceptosDeCategoria tabla={p.tabla} categoria={p.b.categoria} />
        <b>Solo para esta persona</b>
        {p.b.conceptos.map((x, i) => (
          <div className="alta-familiar" key={i}>
            <Campo etiqueta="Concepto">{(c) => <Texto {...c} valor={x.nombre} alCambiar={(v) => concepto(i, { nombre: v })} data-prueba="alta-concepto-nombre" />}</Campo>
            <Campo etiqueta="Importe (€)">{(c) => <Importe {...c} valor={x.importe} alCambiar={(v) => concepto(i, { importe: v })} data-prueba="alta-concepto-importe" />}</Campo>
            <Campo etiqueta="Se paga">{(c) => <Selector {...c} valor={x.periodicidad} alCambiar={(v) => concepto(i, { periodicidad: v as 'mes' | 'paga' })} opciones={[{ valor: 'mes', texto: 'Al mes' }, { valor: 'paga', texto: 'Por paga' }]} />}</Campo>
            <Boton variante="fantasma" onClick={() => p.cambiar('conceptos', p.b.conceptos.filter((_, j) => j !== i))}><Trash2 size={16} aria-hidden="true" /> Quitar</Boton>
          </div>
        ))}
        <Boton onClick={() => p.cambiar('conceptos', [...p.b.conceptos, { ...CONCEPTO_VACIO }])} data-prueba="alta-concepto-anadir">Añadir concepto</Boton>
        <Fallo p={p} k="conceptos" />
      </Plegado>
      <Plegado titulo="Antigüedad" resumen="Fecha tope, porcentaje fijo y si cuenta solo lo trabajado." prueba="alta-mas-antiguedad" abierto={conError(p, 'antiguedadTope', 'antiguedadPct', 'antiguedadSoloTrabajado')}>
        <div className="alta-g3">
          <Dia_ p={p} k="antiguedadTope" etiqueta="Fecha tope" />
          <Txt p={p} k="antiguedadPct" etiqueta="Porcentaje fijo (%)" inputMode="decimal" />
          <Sel p={p} k="antiguedadSoloTrabajado" etiqueta="Contar solo lo trabajado" opciones={SI_NO} />
        </div>
      </Plegado>
    </div>
  )
}

// ───────── IRPF ─────────
/** Dentro de «Otras situaciones del modelo 145», cuando ya lo ha traído. */
export function Irpf145Ampliado(p: Props) {
  return (
    <>
      <Txt p={p} k="ejercicio" etiqueta="Año del modelo" inputMode="numeric" />
      <Sel p={p} k="ceutaMelilla" etiqueta="Ceuta, Melilla o La Palma" opciones={CEUTA} />
      <Txt p={p} k="rentasIrregulares" etiqueta="Rentas irregulares (€)" inputMode="decimal" />
      <Txt p={p} k="otrosGastos" etiqueta="Otros gastos deducibles (€)" inputMode="decimal" />
      <Txt p={p} k="prevision" etiqueta="Previsión de salario del año (€)" ayuda="Para calcular la retención." inputMode="decimal" />
    </>
  )
}
export function LimitesIrpf(p: Props) {
  return (
    <Plegado titulo="Límites del porcentaje" resumen="El mínimo y el máximo que se le puede retener." prueba="alta-mas-limites" abierto={conError(p, 'irpfMin', 'irpfMax')}>
      <div className="alta-g3">
        <Txt p={p} k="irpfMin" etiqueta="Mínimo (%)" inputMode="decimal" />
        <Txt p={p} k="irpfMax" etiqueta="Máximo (%)" inputMode="decimal" />
      </div>
    </Plegado>
  )
}

// ───────── Cómo cobra ─────────
export function CobroAmpliado(p: Props) {
  return (
    <div className="alta-plegados">
      {p.b.pago === 'transferencia' && (
        <Plegado titulo="Repartir en varias cuentas" resumen="Un importe fijo en la principal y el resto en otras dos." prueba="alta-mas-cuentas" abierto={conError(p, 'fijoPrincipal', 'iban2', 'iban3')}>
          <div className="alta-g3">
            <Campo etiqueta="Fijo en la principal (€)" error={p.errores.fijoPrincipal || undefined}>{(c) => <Importe {...c} valor={p.b.fijoPrincipal} alCambiar={(v) => p.cambiar('fijoPrincipal', v)} data-prueba="alta-fijoPrincipal" />}</Campo>
            <Txt p={p} k="iban2" etiqueta="Segunda cuenta (IBAN)" ayuda={bancoDeIban(p.b.iban2) || undefined} />
            <Txt p={p} k="iban3" etiqueta="Tercera cuenta (IBAN)" ayuda={bancoDeIban(p.b.iban3) || undefined} />
          </div>
        </Plegado>
      )}
      <Plegado titulo="Contabilidad" resumen="La cuenta contable de esta persona." prueba="alta-mas-contabilidad" abierto={conError(p, 'cuentaContable')}>
        <div className="alta-g3"><Txt p={p} k="cuentaContable" etiqueta="Cuenta contable" inputMode="numeric" /></div>
      </Plegado>
    </div>
  )
}
