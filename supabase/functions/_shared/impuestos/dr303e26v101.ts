// supabase/functions/_shared/impuestos/dr303e26v101.ts
//
// NO SE TOCA A MANO: lo escribe scripts/conta/i01/dr303.mjs desde
// docs/conta/referencia/dr303e26v101.json (y este, desde el Excel oficial de la AEAT
// DR303e26v101.xlsx, sha256 0be8b156da2250c6b11f6253e0165221ed2e549ec4c65a562021bec6b9b8489b).

export interface CampoDr { n: number; pos: number | null; lon: number | null; tipo: string | null; descripcion: string; casilla: string | null; constante: string | null; validacion: string | null }
export interface HojaDr { campos: CampoDr[]; total: number | null }

export const DR303E26V101 = {
  "version": "1.01",
  "sha256": "0be8b156da2250c6b11f6253e0165221ed2e549ec4c65a562021bec6b9b8489b",
  "hojas": {
    "DP30300": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Constante.",
          "casilla": null,
          "constante": "<T",
          "validacion": "\"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "An",
          "descripcion": "Modelo",
          "casilla": null,
          "constante": "303",
          "validacion": "\"303\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Discriminante",
          "casilla": null,
          "constante": "0",
          "validacion": "\"0\""
        },
        {
          "n": 4,
          "pos": 7,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Ejercicio de devengo (EEEE)",
          "casilla": null,
          "constante": null,
          "validacion": "Nota 2"
        },
        {
          "n": 5,
          "pos": 11,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Período. (PP)",
          "casilla": null,
          "constante": null,
          "validacion": "\"01\"...\"12\" o \"1T\"…\"4T\""
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 5,
          "tipo": "An",
          "descripcion": "Tipo y cierre",
          "casilla": null,
          "constante": "0000>",
          "validacion": "\"0000>\""
        },
        {
          "n": 7,
          "pos": 18,
          "lon": 5,
          "tipo": "An",
          "descripcion": "Constante",
          "casilla": null,
          "constante": "<AUX>",
          "validacion": "\"<AUX>\""
        },
        {
          "n": 8,
          "pos": 23,
          "lon": 70,
          "tipo": "An",
          "descripcion": "Reservado para la Administración. Rellenar con blancos",
          "casilla": null,
          "constante": null,
          "validacion": "BLANCOS"
        },
        {
          "n": 9,
          "pos": 93,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Versión del Programa (Nota 1)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 10,
          "pos": 97,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Reservado para la Administración. Rellenar con blancos",
          "casilla": null,
          "constante": null,
          "validacion": "BLANCOS"
        },
        {
          "n": 11,
          "pos": 101,
          "lon": 9,
          "tipo": "An",
          "descripcion": "NIF Empresa Desarrollo (Nota 1)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 12,
          "pos": 110,
          "lon": 213,
          "tipo": "An",
          "descripcion": "Reservado para la Administración. Rellenar con blancos",
          "casilla": null,
          "constante": null,
          "validacion": "BLANCOS"
        },
        {
          "n": 13,
          "pos": 323,
          "lon": 6,
          "tipo": "An",
          "descripcion": "Constante",
          "casilla": null,
          "constante": "</AUX>",
          "validacion": "\"</AUX>\""
        },
        {
          "n": 14,
          "pos": 329,
          "lon": null,
          "tipo": "An",
          "descripcion": "Contenido del fichero. Aquí se debe incluir el contenido de las páginas correspondientes a la declaración según el formato descrito para cada página en este mismo documento",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 15,
          "pos": null,
          "lon": 18,
          "tipo": "An",
          "descripcion": "Constante. </T+ modelo+discriminante+Ejercicio+periodo+Tipo+>",
          "casilla": null,
          "constante": "</T3030AAAAPP0000>",
          "validacion": "\"</T3030AAAAPP0000>\""
        }
      ],
      "total": null
    },
    "DP30301": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "Obligatorio Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "303",
          "validacion": "Obligatorio Constante \"303\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "01000",
          "validacion": "Obligatorio Constante \"01000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "Obligatorio Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "En blanco"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Tipo Declaración",
          "casilla": null,
          "constante": null,
          "validacion": "Obligatorio PI Nota 1"
        },
        {
          "n": 7,
          "pos": 14,
          "lon": 9,
          "tipo": "An",
          "descripcion": "Identificación (1) - NIF",
          "casilla": null,
          "constante": null,
          "validacion": "Obligatorio"
        },
        {
          "n": 8,
          "pos": 23,
          "lon": 80,
          "tipo": "An",
          "descripcion": "Identificación (1) - Apellidos y nombre o Razón social",
          "casilla": null,
          "constante": null,
          "validacion": "Obligatorio"
        },
        {
          "n": 9,
          "pos": 103,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Devengo (2) - Ejercicio",
          "casilla": null,
          "constante": null,
          "validacion": "Obligatorio"
        },
        {
          "n": 10,
          "pos": 107,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Devengo (2) - Período",
          "casilla": null,
          "constante": null,
          "validacion": "Obligatorio \"01\",..., \"12\" o \"1T\" … \"4T\""
        },
        {
          "n": 11,
          "pos": 109,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Tributación exclusivamente foral. Sujeto pasivo que tributa exclusivamente a una Administración tributaria Foral con IVA a la importación liquidado por la Aduana pendiente de ingreso",
          "casilla": null,
          "constante": null,
          "validacion": "\"1\" SI, \"2\" NO. Nota 5"
        },
        {
          "n": 12,
          "pos": 110,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Sujeto pasivo inscrito en el Registro de devolución mensual (art. 30 RIVA)",
          "casilla": null,
          "constante": null,
          "validacion": "\"1\" SI, \"2\" NO. Nota 5"
        },
        {
          "n": 13,
          "pos": 111,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Sujeto pasivo que tributa exclusivamente en régimen simplificado",
          "casilla": null,
          "constante": null,
          "validacion": "\"1\" SI (sólo RS), \"2\" NO (RG + RS), \"3\" NO (sólo RG). Nota 5"
        },
        {
          "n": 14,
          "pos": 112,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Autoliquidación conjunta",
          "casilla": null,
          "constante": null,
          "validacion": "\"1\" SI, \"2\" NO. Nota 5"
        },
        {
          "n": 15,
          "pos": 113,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Sujeto pasivo acogido al régimen especial del criterio de Caja (art. 163 undecies LIVA)",
          "casilla": null,
          "constante": null,
          "validacion": "\"1\" SI, \"2\" NO. Nota 5"
        },
        {
          "n": 16,
          "pos": 114,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Sujeto pasivo destinatario de operaciones acogidas al régimen especial del criterio de caja",
          "casilla": null,
          "constante": null,
          "validacion": "\"1\" SI, \"2\" NO. Nota 5"
        },
        {
          "n": 17,
          "pos": 115,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Opción por la aplicación de la prorrata especial (art. 103.Dos.1º LIVA)",
          "casilla": null,
          "constante": null,
          "validacion": "Nota 6. Nota 5"
        },
        {
          "n": 18,
          "pos": 116,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Revocación de la opción por la aplicación de la prorrata especial",
          "casilla": null,
          "constante": null,
          "validacion": "Nota 6. Nota 5"
        },
        {
          "n": 19,
          "pos": 117,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Sujeto pasivo declarado en concurso de acreedores en el presente período de liquidación",
          "casilla": null,
          "constante": null,
          "validacion": "\"1\" SI, \"2\" NO. Nota 5"
        },
        {
          "n": 20,
          "pos": 118,
          "lon": 8,
          "tipo": "An",
          "descripcion": "Identificación (1) - Fecha en que se dictó el auto de declaración de concurso",
          "casilla": null,
          "constante": null,
          "validacion": "DDMMYYYY"
        },
        {
          "n": 21,
          "pos": 126,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Identificación (1) - Tipo de autoliquidación si se ha dictado auto de declaración de concurso en este período",
          "casilla": null,
          "constante": null,
          "validacion": "\"1\" SI Preconcursal, \"2\" SI Postconcursal blanco NO. Nota 5"
        },
        {
          "n": 22,
          "pos": 127,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Sujeto pasivo acogido voluntariamente al SII",
          "casilla": null,
          "constante": null,
          "validacion": "\"1\" SI, \"2\" NO. Nota 5"
        },
        {
          "n": 23,
          "pos": 128,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Sujeto pasivo exonerado de la Declaración-resumen anual del IVA, modelo 390",
          "casilla": null,
          "constante": null,
          "validacion": "Nota 4. Nota 5"
        },
        {
          "n": 24,
          "pos": 129,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Sujeto pasivo con volumen anual de operaciones distinto de cero (art. 121 LIVA)",
          "casilla": null,
          "constante": null,
          "validacion": "Nota 3. Nota 5"
        },
        {
          "n": 25,
          "pos": 130,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Identificación (1) - Sujeto pasivo con derecho a deducir pago a cuenta de entregas de gasolinas, gasóleos y biocarburantes posteriores a la ultimación del régimen de depósito distinto del aduanero",
          "casilla": null,
          "constante": null,
          "validacion": "\"1\" SI, \"2\" NO. Nota 8. Nota 9. Nota 5"
        },
        {
          "n": 26,
          "pos": 131,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Base imponible [150]",
          "casilla": "150",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 27,
          "pos": 148,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Tipo % [151]",
          "casilla": "151",
          "constante": "00000",
          "validacion": "Constante \"00000\""
        },
        {
          "n": 28,
          "pos": 153,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Cuota [152]",
          "casilla": "152",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 29,
          "pos": 170,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Base imponible [165]",
          "casilla": "165",
          "constante": null,
          "validacion": "15 enteros y 2 decimales."
        },
        {
          "n": 30,
          "pos": 187,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Tipo % [166]",
          "casilla": "166",
          "constante": "00000",
          "validacion": "Constante \"00000\""
        },
        {
          "n": 31,
          "pos": 192,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Cuota [167]",
          "casilla": "167",
          "constante": null,
          "validacion": "15 enteros y 2 decimales."
        },
        {
          "n": 32,
          "pos": 209,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Base imponible [01]",
          "casilla": "01",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 33,
          "pos": 226,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Tipo % [02]",
          "casilla": "02",
          "constante": "00400",
          "validacion": "Constante \"00400\". Nota 7"
        },
        {
          "n": 34,
          "pos": 231,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Cuota [03]",
          "casilla": "03",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 35,
          "pos": 248,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Base imponible [153]",
          "casilla": "153",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 36,
          "pos": 265,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Tipo % [154]",
          "casilla": "154",
          "constante": "00000",
          "validacion": "Constante \"00000\""
        },
        {
          "n": 37,
          "pos": 270,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Cuota [155]",
          "casilla": "155",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 38,
          "pos": 287,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Base imponible [04]",
          "casilla": "04",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 39,
          "pos": 304,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Tipo % [05]",
          "casilla": "05",
          "constante": "01000",
          "validacion": "Constante \"01000\". Nota 7"
        },
        {
          "n": 40,
          "pos": 309,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Cuota [06]",
          "casilla": "06",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 41,
          "pos": 326,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Base imponible [07]",
          "casilla": "07",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 42,
          "pos": 343,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Tipo % [08]",
          "casilla": "08",
          "constante": "02100",
          "validacion": "Constante \"02100\". Nota 7"
        },
        {
          "n": 43,
          "pos": 348,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Régimen general - Cuota [09]",
          "casilla": "09",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 44,
          "pos": 365,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Adquisiciones intracomunitarias de bienes y servicios - Base imponible [10]",
          "casilla": "10",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 45,
          "pos": 382,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Adquisiciones intracomunitarias de bienes y servicios - Cuota [11]",
          "casilla": "11",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 46,
          "pos": 399,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Otras operaciones con inversión del sujeto pasivo (excepto. adq. intracom) - Base imponible [12]",
          "casilla": "12",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 47,
          "pos": 416,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Otras operaciones con inversión del sujeto pasivo (excepto. adq. intracom) - Cuota [13]",
          "casilla": "13",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 48,
          "pos": 433,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Modificación bases y cuotas- Base imponible [14]",
          "casilla": "14",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 49,
          "pos": 450,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Modificación bases y cuotas - Cuota [15]",
          "casilla": "15",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 50,
          "pos": 467,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Base imponible [156]",
          "casilla": "156",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 51,
          "pos": 484,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Tipo % [157]",
          "casilla": "157",
          "constante": "00175",
          "validacion": "Constante \"00175\". Nota 7"
        },
        {
          "n": 52,
          "pos": 489,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Cuota [158]",
          "casilla": "158",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 53,
          "pos": 506,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Base imponible [168]",
          "casilla": "168",
          "constante": null,
          "validacion": "15 enteros y 2 decimales."
        },
        {
          "n": 54,
          "pos": 523,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Tipo % [169]",
          "casilla": "169",
          "constante": "00050",
          "validacion": "\"00050\". Nota 7."
        },
        {
          "n": 55,
          "pos": 528,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Cuota [170]",
          "casilla": "170",
          "constante": null,
          "validacion": "15 enteros y 2 decimales."
        },
        {
          "n": 56,
          "pos": 545,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Base imponible [16]",
          "casilla": "16",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 57,
          "pos": 562,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Tipo % [17]",
          "casilla": "17",
          "constante": "00000",
          "validacion": "Constante \"00000\""
        },
        {
          "n": 58,
          "pos": 567,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Cuota [18]",
          "casilla": "18",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 59,
          "pos": 584,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Base imponible [19]",
          "casilla": "19",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 60,
          "pos": 601,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Tipo % [20]",
          "casilla": "20",
          "constante": "00140",
          "validacion": "Constante \"00140\". Nota 7"
        },
        {
          "n": 61,
          "pos": 606,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Cuota [21]",
          "casilla": "21",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 62,
          "pos": 623,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Base imponible [22]",
          "casilla": "22",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 63,
          "pos": 640,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Tipo % [23]",
          "casilla": "23",
          "constante": "00520",
          "validacion": "Constante \"00520\". Nota 7"
        },
        {
          "n": 64,
          "pos": 645,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Recargo equivalencia - Cuota [24]",
          "casilla": "24",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 65,
          "pos": 662,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Modificaciones bases y cuotas del recargo de equivalencia - Base imponible [25]",
          "casilla": "25",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 66,
          "pos": 679,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Modificaciones bases y cuotas del recargo de equivalencia - Cuota [26]",
          "casilla": "26",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 67,
          "pos": 696,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Devengado - Total cuota devengada ( [152] + [167] + [03] + [155] + [06] + [09] + [11] + [13] + [15] + [158] + [170] + [18] + [21] + [24] + [26] ) [27]",
          "casilla": "27",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 68,
          "pos": 713,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Por cuotas soportadas en operaciones interiores corrientes - Base [28]",
          "casilla": "28",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 69,
          "pos": 730,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Por cuotas soportadas en operaciones interiores corrientes - Cuota [29]",
          "casilla": "29",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 70,
          "pos": 747,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Por cuotas soportadas en operaciones interiores con bienes de inversión - Base [30]",
          "casilla": "30",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 71,
          "pos": 764,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Por cuotas soportadas en operaciones interiores con bienes de inversión - Cuota [31]",
          "casilla": "31",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 72,
          "pos": 781,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Por cuotas soportadas en las importaciones de bienes corrientes - Base [32]",
          "casilla": "32",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 73,
          "pos": 798,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Por cuotas soportadas en las importaciones de bienes corrientes - Cuota [33]",
          "casilla": "33",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 74,
          "pos": 815,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Por cuotas soportadas en las importaciones de bienes de inversión - Base [34]",
          "casilla": "34",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 75,
          "pos": 832,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Por cuotas soportadas en las importaciones de bienes de inversión - Cuota [35]",
          "casilla": "35",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 76,
          "pos": 849,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - En adquisiciones intracomunitarias de bienes y servicios corrientes - Base [36]",
          "casilla": "36",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 77,
          "pos": 866,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - En adquisiciones intracomunitarias de bienes y servicios corrientes - Cuota [37]",
          "casilla": "37",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 78,
          "pos": 883,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - En adquisiciones intracomunitarias de bienes de inversión - Base [38]",
          "casilla": "38",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 79,
          "pos": 900,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - En adquisiciones intracomunitarias de bienes de inversión - Cuota [39]",
          "casilla": "39",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 80,
          "pos": 917,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Rectificación de deducciones - Base [40]",
          "casilla": "40",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 81,
          "pos": 934,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Rectificación de deducciones - Cuota [41]",
          "casilla": "41",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 82,
          "pos": 951,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Compensaciones Régimen Especial A.G. y P. - Cuota [42]",
          "casilla": "42",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 83,
          "pos": 968,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Regularización inversiones - Cuota [43]",
          "casilla": "43",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 84,
          "pos": 985,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Regularización por aplicación del porcentaje definitivo de prorrata - Cuota [44]",
          "casilla": "44",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 85,
          "pos": 1002,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Total a deducir ( [29] + [31] + [33] + [35] + [37] + [39] + [41] + [42] + [43] + [44] ) - Cuota [45]",
          "casilla": "45",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 86,
          "pos": 1019,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - Regimen General - IVA Deducible - Resultado régimen general ( [27] - [45] ) - Cuota [46]",
          "casilla": "46",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 87,
          "pos": 1036,
          "lon": 521,
          "tipo": "An",
          "descripcion": "Reservado para la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 88,
          "pos": 1557,
          "lon": 13,
          "tipo": "An",
          "descripcion": "Reservado para la AEAT - Sello electrónico reservado para la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 89,
          "pos": 1570,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indicador de fin de registro",
          "casilla": null,
          "constante": "</T30301000>",
          "validacion": "Obligatorio Constante \"</T30301000>\""
        }
      ],
      "total": 1581
    },
    "DP30302": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "Obligatorio Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "303",
          "validacion": "Obligatorio Constante \"303\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "02000",
          "validacion": "Obligatorio Constante \"02000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "Obligatorio Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria. Blanco (No complementaria) o \"C\" (Complementaria)",
          "casilla": null,
          "constante": null,
          "validacion": "Nota 1"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 1 - Código",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 7,
          "pos": 15,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 1 - Volumen de ingresos",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 8,
          "pos": 32,
          "lon": 6,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 1 - Índice de cuota",
          "casilla": null,
          "constante": null,
          "validacion": "1 entero y 5 decimales"
        },
        {
          "n": 9,
          "pos": 38,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 1 - Cuota devengada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 10,
          "pos": 55,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 1 - 1T/2T/3T - Porcentaje ingreso a cuenta",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 11,
          "pos": 60,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 1 - 1T/2T/3T - Ingreso a cuenta [A]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 12,
          "pos": 77,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 1 - 4T - Cuota soportada operaciones corrientes",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 13,
          "pos": 94,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 1 - 4T - Cuota anual derivada del regimen simplificado [B]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 14,
          "pos": 111,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 2 - Código",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 15,
          "pos": 113,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 2 - Volumen de ingresos",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 16,
          "pos": 130,
          "lon": 6,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 2 - Índice de cuota",
          "casilla": null,
          "constante": null,
          "validacion": "1 entero y 5 decimales"
        },
        {
          "n": 17,
          "pos": 136,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 2 - Cuota devengada",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 18,
          "pos": 153,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 2 - 1T/2T/3T - Porcentaje ingreso a cuenta",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 19,
          "pos": 158,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 2 - 1T/2T/3T - Ingreso a cuenta [A]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 20,
          "pos": 175,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 2 - 4T - Cuota soportada operaciones corrientes",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 21,
          "pos": 192,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 2 - 4T - Cuota anual derivada del regimen simplificado [B]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 22,
          "pos": 209,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Epigrafe IAE",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 23,
          "pos": 213,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Epigrafe IAE - Indicador auxiliar de actividad en el caso de epígrafes 691.9 y 722",
          "casilla": null,
          "constante": null,
          "validacion": "blanco, \"1\" o \"2\" (Nota 3)"
        },
        {
          "n": 24,
          "pos": 214,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 1 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 25,
          "pos": 224,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 1 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 26,
          "pos": 241,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 2 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 27,
          "pos": 251,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 2 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 28,
          "pos": 268,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 3 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 29,
          "pos": 278,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 3 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 30,
          "pos": 295,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 4 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 31,
          "pos": 305,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 4 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 32,
          "pos": 322,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 5 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 33,
          "pos": 332,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 5 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 34,
          "pos": 349,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 6 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 35,
          "pos": 359,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 6 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 36,
          "pos": 376,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 7 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 37,
          "pos": 386,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo 7 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 38,
          "pos": 403,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Cuota devengada operaciones corrientes [C]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 39,
          "pos": 420,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Reducciones [D]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 40,
          "pos": 437,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - 1T/2T/3T - Indice corrector activ. de temporada [Z]",
          "casilla": null,
          "constante": null,
          "validacion": "1 entero y 2 decimales"
        },
        {
          "n": 41,
          "pos": 440,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - 1T/2T/3T - Porcentaje ingreso a cuenta [E]",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 42,
          "pos": 445,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - 1T/2T/3T - Ingreso a cuenta ( ([C] - [D] ) x [E]) [F]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 43,
          "pos": 462,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - 4T - Cuotas soportadas operaciones corrientes [G]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 44,
          "pos": 479,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - 4T - Índice corrector de actividades de temporada [H]",
          "casilla": null,
          "constante": null,
          "validacion": "1 entero y 2 decimales"
        },
        {
          "n": 45,
          "pos": 482,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - 4T - RESULTADO (( [C] - [D] - [G] ) x [H]) [I]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 46,
          "pos": 499,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - 4T - Porcentaje cuota mínima [J]",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 47,
          "pos": 504,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - 4T - Devolución cuotas soportadas otros países [K]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 48,
          "pos": 521,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - 4T - Cuota mínima [L]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 49,
          "pos": 538,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - 4T - Cuota anual derivada RS [M]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 50,
          "pos": 555,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Epigrafe IAE",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 51,
          "pos": 559,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Epigrafe IAE - Indicador auxiliar de actividad en el caso de epígrafes 691.9 y 722",
          "casilla": null,
          "constante": null,
          "validacion": "blanco, \"1\" o \"2\" (Nota 3)"
        },
        {
          "n": 52,
          "pos": 560,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 1 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 53,
          "pos": 570,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 1 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 54,
          "pos": 587,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 2 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 55,
          "pos": 597,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 2 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 56,
          "pos": 614,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 3 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 57,
          "pos": 624,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 3 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 58,
          "pos": 641,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 4 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 59,
          "pos": 651,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 4 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 60,
          "pos": 668,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 5 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 61,
          "pos": 678,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 5 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 62,
          "pos": 695,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 6 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 63,
          "pos": 705,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 6 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 64,
          "pos": 722,
          "lon": 10,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 7 - Nº Unidades",
          "casilla": null,
          "constante": null,
          "validacion": "8 enteros y 2 decimales"
        },
        {
          "n": 65,
          "pos": 732,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo 7 - Importe",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 66,
          "pos": 749,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Cuota devengada operaciones corrientes [C]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 67,
          "pos": 766,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Reducciones [D]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 68,
          "pos": 783,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - 1T/2T/3T - Indice corrector activ. de temporada [Z]",
          "casilla": null,
          "constante": null,
          "validacion": "1 entero y 2 decimales"
        },
        {
          "n": 69,
          "pos": 786,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - 1T/2T/3T - Porcentaje ingreso a cuenta [E]",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 70,
          "pos": 791,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - 1T/2T/3T - Ingreso a cuenta ( ([C] - [D] ) x [E]) [F]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 71,
          "pos": 808,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - 4T - Cuotas soportadas operaciones corrientes [G]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 72,
          "pos": 825,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - 4T - Índice corrector de actividades de temporada [H]",
          "casilla": null,
          "constante": null,
          "validacion": "1 entero y 2 decimales"
        },
        {
          "n": 73,
          "pos": 828,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - 4T - RESULTADO (( [C] - [D] - [G] ) x [H]) [I]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 74,
          "pos": 845,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - 4T - Porcentaje cuota mínima [J]",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 75,
          "pos": 850,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - 4T - Devolución cuotas soportadas otros países [K]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 76,
          "pos": 867,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - 4T - Cuota mínima [L]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 77,
          "pos": 884,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - 4T - Cuota anual derivada RS [M]",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 78,
          "pos": 901,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS - 1T/2T/3T - Suma de ingresos a cuenta del conjunto de actividades (A1 + A2 + A3 + … + F1 + F2 + F3 + ...) [47]",
          "casilla": "47",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 79,
          "pos": 918,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - (A+B) Actividades en RS - 4T - Suma de cuotas derivadas RS del conjunto de actividades ( B1 + B2 + ... + M1 + M2 + ... ) [48]",
          "casilla": "48",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 80,
          "pos": 935,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A+B) Actividades en RS - 4T - Suma de ingresos a cuenta realizados en el ejercicio [49]",
          "casilla": "49",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 81,
          "pos": 952,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - (A+B) Actividades en RS - 4T - Resultado ( [48] - [49] ) [50]",
          "casilla": "50",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 82,
          "pos": 969,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - Cuotas devengadas - Adquisiciones intracomunitarias de bienes [51]",
          "casilla": "51",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 83,
          "pos": 986,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - Cuotas devengadas - Entregas de activos fijos [52]",
          "casilla": "52",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 84,
          "pos": 1003,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - Cuotas devengadas - IVA devengado por inversión del sujeto pasivo [53]",
          "casilla": "53",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 85,
          "pos": 1020,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - Cuotas devengadas - Total cuota resultante Si 1T, 2T, 3T: ( [47] + [51] + [52] + [53] ) [54] Si 4T: ( [50] + [51] + [52] + [53] ) [54]",
          "casilla": "54",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 86,
          "pos": 1037,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - IVA deducible - Adquisición o importación de activos fijos [55]",
          "casilla": "55",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 87,
          "pos": 1054,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - IVA deducible - Regularización bienes de inversión [56]",
          "casilla": "56",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 88,
          "pos": 1071,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - IVA deducible - Total IVA deducible ( [55] + [56] ) [57]",
          "casilla": "57",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 89,
          "pos": 1088,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Liquidación (3) - RS - Resultado RS ( [54] - [57] ) [58]",
          "casilla": "58",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 90,
          "pos": 1105,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - ACTIVIDAD DE TEMPORADA: nº de días en los que se ejerció la actividad en el año anterior - 1T/2T/3T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 91,
          "pos": 1108,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Número de días de ejercicio de la actividad en el trimestre - 1T/2T/3T",
          "casilla": null,
          "constante": null,
          "validacion": "2 enteros"
        },
        {
          "n": 92,
          "pos": 1110,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Reservado para la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 93,
          "pos": 1113,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Actividad de temporada. Número de días de ejercicio - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 94,
          "pos": 1116,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Reservado para la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 95,
          "pos": 1120,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Cuotas soportadas - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 96,
          "pos": 1137,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Compensaciones satisfechas a sujetos pasivos en R.E.A.G.P. - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 97,
          "pos": 1154,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Personal Empleado - Personal Asalariado - Horas anuales - Mayores de 19 años",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 98,
          "pos": 1161,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Personal Empleado - Personal Asalariado - Horas anuales - Menores de 19 años y trabajadores con contratos de aprendizaje o formación que no sean personas con discapacidad",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 99,
          "pos": 1168,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Personal Empleado - Personal Asalariado - Horas anuales - Personas con discapacidad con grado de discapacidad igual o superior al 33 por 100",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 100,
          "pos": 1175,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Personal Empleado - Personal Asalariado - Horas anuales - Horas anuales fijadas en el convenio colectivo vigente",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros"
        },
        {
          "n": 101,
          "pos": 1179,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Personal Empleado - Personal No Asalariado - Horas anuales: titular",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros. Nota 6"
        },
        {
          "n": 102,
          "pos": 1183,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Personal Empleado - Personal No Asalariado - El titular es una persona con discapacidad en grado igual o superior al 33 por 100",
          "casilla": null,
          "constante": null,
          "validacion": "X o blanco"
        },
        {
          "n": 103,
          "pos": 1184,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Personal Empleado - Personal No Asalariado - Horas anuales: cónyuge",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros. Nota 6"
        },
        {
          "n": 104,
          "pos": 1188,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Personal Empleado - Personal No Asalariado - Horas anuales: hijos menores de 18 años",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros. Nota 6"
        },
        {
          "n": 105,
          "pos": 1195,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Capacidad",
          "casilla": null,
          "constante": null,
          "validacion": "2 enteros"
        },
        {
          "n": 106,
          "pos": 1197,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Mesas",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros"
        },
        {
          "n": 107,
          "pos": 1201,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 108,
          "pos": 1204,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Capacidad",
          "casilla": null,
          "constante": null,
          "validacion": "2 enteros"
        },
        {
          "n": 109,
          "pos": 1206,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Mesas",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros"
        },
        {
          "n": 110,
          "pos": 1210,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 111,
          "pos": 1213,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Capacidad",
          "casilla": null,
          "constante": null,
          "validacion": "2 enteros"
        },
        {
          "n": 112,
          "pos": 1215,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Mesas",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros"
        },
        {
          "n": 113,
          "pos": 1219,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 114,
          "pos": 1222,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Capacidad",
          "casilla": null,
          "constante": null,
          "validacion": "2 enteros"
        },
        {
          "n": 115,
          "pos": 1224,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Mesas",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros"
        },
        {
          "n": 116,
          "pos": 1228,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Mesas - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 117,
          "pos": 1231,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - ACTIVIDAD DE TEMPORADA: nº de días en los que se ejerció la actividad en el año anterior - 1T/2T/3T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 118,
          "pos": 1234,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Número de días de ejercicio de la actividad en el trimestre - 1T/2T/3T",
          "casilla": null,
          "constante": null,
          "validacion": "2 enteros"
        },
        {
          "n": 119,
          "pos": 1236,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Reservado para la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 120,
          "pos": 1239,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Actividad de temporada. Número de días de ejercicio - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 121,
          "pos": 1242,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Reservado para la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 122,
          "pos": 1246,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Cuotas soportadas - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 123,
          "pos": 1263,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Compensaciones satisfechas a sujetos pasivos en R.E.A.G.P. - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 124,
          "pos": 1280,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Personal Empleado - Personal Asalariado - Horas anuales - Mayores de 19 años",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 125,
          "pos": 1287,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Personal Empleado - Personal Asalariado - Horas anuales - Menores de 19 años y trabajadores con contratos de aprendizaje o formación que no sean personas con discapacidad",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 126,
          "pos": 1294,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Personal Empleado - Personal Asalariado - Horas anuales - Personas con discapacidad con grado de discapacidad igual o superior al 33 por 100",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 127,
          "pos": 1301,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Personal Empleado - Personal Asalariado - Horas anuales - Horas anuales fijadas en el convenio colectivo vigente",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros"
        },
        {
          "n": 128,
          "pos": 1305,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Personal Empleado - Personal No Asalariado - Horas anuales: titular",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros. Nota 6"
        },
        {
          "n": 129,
          "pos": 1309,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Personal Empleado - Personal No Asalariado - El titular es una persona con discapacidad en grado igual o superior al 33 por 100",
          "casilla": null,
          "constante": null,
          "validacion": "X o blanco"
        },
        {
          "n": 130,
          "pos": 1310,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Personal Empleado - Personal No Asalariado - Horas anuales: cónyuge",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros. Nota 6"
        },
        {
          "n": 131,
          "pos": 1314,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Personal Empleado - Personal No Asalariado - Horas anuales: hijos menores de 18 años",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros. Nota 6"
        },
        {
          "n": 132,
          "pos": 1321,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Capacidad",
          "casilla": null,
          "constante": null,
          "validacion": "2 enteros"
        },
        {
          "n": 133,
          "pos": 1323,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Mesas",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros"
        },
        {
          "n": 134,
          "pos": 1327,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 135,
          "pos": 1330,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Capacidad",
          "casilla": null,
          "constante": null,
          "validacion": "2 enteros"
        },
        {
          "n": 136,
          "pos": 1332,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Mesas",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros"
        },
        {
          "n": 137,
          "pos": 1336,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 138,
          "pos": 1339,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Capacidad",
          "casilla": null,
          "constante": null,
          "validacion": "2 enteros"
        },
        {
          "n": 139,
          "pos": 1341,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Mesas",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros"
        },
        {
          "n": 140,
          "pos": 1345,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 141,
          "pos": 1348,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Capacidad",
          "casilla": null,
          "constante": null,
          "validacion": "2 enteros"
        },
        {
          "n": 142,
          "pos": 1350,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Mesas",
          "casilla": null,
          "constante": null,
          "validacion": "4 enteros"
        },
        {
          "n": 143,
          "pos": 1354,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Mesas - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 144,
          "pos": 1357,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 1 - Cuotas soportadas - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 145,
          "pos": 1374,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 1 - Compensaciones satisfechas a sujetos pasivos en R.E.A.G.P. - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 146,
          "pos": 1391,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 2 - Cuotas soportadas - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 147,
          "pos": 1408,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (A) Actividades agrícolas, ganaderas y forestales - Actividad 2 - Compensaciones satisfechas a sujetos pasivos en R.E.A.G.P. - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 148,
          "pos": 1425,
          "lon": 110,
          "tipo": "Num",
          "descripcion": "Reservado para la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 149,
          "pos": 1535,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Superficie de horno - Superficie - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 150,
          "pos": 1542,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Superficie de horno - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 151,
          "pos": 1545,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Superficie de horno - Superficie - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 152,
          "pos": 1552,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Superficie de horno - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 153,
          "pos": 1555,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Superficie de horno - Superficie - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 154,
          "pos": 1562,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Superficie de horno - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 155,
          "pos": 1565,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Superficie de horno - Superficie - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 156,
          "pos": 1572,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 1 - Módulo Superficie de horno - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 157,
          "pos": 1575,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Superficie de horno - Superficie - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 158,
          "pos": 1582,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Superficie de horno - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 159,
          "pos": 1585,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Superficie de horno - Superficie - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 160,
          "pos": 1592,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Superficie de horno - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 161,
          "pos": 1595,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Superficie de horno - Superficie - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 162,
          "pos": 1602,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Superficie de horno - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 163,
          "pos": 1605,
          "lon": 7,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Superficie de horno - Superficie - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "7 enteros"
        },
        {
          "n": 164,
          "pos": 1612,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Liquidación (3) - RS - (B) Actividades en RS (exc. a, g y f) - Actividad 2 - Módulo Superficie de horno - Días - 4T",
          "casilla": null,
          "constante": null,
          "validacion": "3 enteros"
        },
        {
          "n": 165,
          "pos": 1615,
          "lon": 274,
          "tipo": "An",
          "descripcion": "Reservado para la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 166,
          "pos": 1889,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indicador de fin de registro",
          "casilla": null,
          "constante": "</T30302000>",
          "validacion": "Obligatorio Constante \"</T30302000>\""
        }
      ],
      "total": 1900
    },
    "DP30303": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "Obligatorio Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "303",
          "validacion": "Obligatorio Constante \"303\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "03000",
          "validacion": "Obligatorio Constante \"03000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "Obligatorio Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Información adicional - Entregas intracomunitarias de bienes y servicios [59]",
          "casilla": "59",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 6,
          "pos": 29,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Información adicional - Exportaciones y operaciones asimiladas [60]",
          "casilla": "60",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 7,
          "pos": 46,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Información adicional - Operaciones no sujetas por reglas de localización (excepto las incluidas en la casilla 123) [120]",
          "casilla": "120",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 8,
          "pos": 63,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Información adicional - Operaciones sujetas con inversión del sujeto pasivo [122]",
          "casilla": "122",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 9,
          "pos": 80,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Información adicional - Operaciones no sujetas por reglas de localización acogidas a los regímenes especiales de ventanilla única [123]",
          "casilla": "123",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 10,
          "pos": 97,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Información adicional - Operaciones sujetas y acogidas a los regímenes especiales de ventanilla única [124]",
          "casilla": "124",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 11,
          "pos": 114,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Información adicional - Importes de las entregas de bienes y prestaciones de servicios a las que habiéndoles sido aplicado el régimen especial del criterio de caja hubieran resultado devengadas conforme a la regla general de devengo contenida en el art. 75 LIVA - Base Imponible [62]",
          "casilla": "62",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 12,
          "pos": 131,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Información adicional - Importes de las entregas de bienes y prestaciones de servicios a las que habiéndoles sido aplicado el régimen especial del criterio de caja hubieran resultado devengadas conforme a la regla general de devengo contenida en el art. 75 LIVA - Cuota [63]",
          "casilla": "63",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 13,
          "pos": 148,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Información adicional - Importes de las adquisiciones de bienes y servicios a las que sea de aplicación o afecte el régimen especial del criterio de caja - Base Imponible [74]",
          "casilla": "74",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 14,
          "pos": 165,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Información adicional - Importes de las adquisiciones de bienes y servicios a las que sea de aplicación o afecte el régimen especial del criterio de caja - Cuota [75]",
          "casilla": "75",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 15,
          "pos": 182,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Resultado - Regularización cuotas art. 80.cinco.5ª LIVA [76]",
          "casilla": "76",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 16,
          "pos": 199,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Resultado - Suma de resultados ( [46] + [58] + [76] ) [64]",
          "casilla": "64",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 17,
          "pos": 216,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Resultado - % Atribuible a la Administración del Estado [65]",
          "casilla": "65",
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 18,
          "pos": 221,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Resultado - Atribuible a la Administración del Estado [66]",
          "casilla": "66",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 19,
          "pos": 238,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Resultado - IVA a la importación liquidado por la Aduana pendiente de ingreso [77]",
          "casilla": "77",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 20,
          "pos": 255,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Resultado - Cuotas a compensar pendientes de periodos anteriores [110]",
          "casilla": "110",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 21,
          "pos": 272,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Resultado - Cuotas a compensar de periodos anteriores aplicadas en este periodo [78]",
          "casilla": "78",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 22,
          "pos": 289,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Resultado - Cuotas a compensar de periodos previos pendientes para periodos posteriores ([110] - [78]) [87]",
          "casilla": "87",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 23,
          "pos": 306,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Resultado - Exclusivamente para sujetos pasivos que tributan conjuntamente a la Administración del Estado y a las Haciendas Forales Resultado de la regularización anual [68]",
          "casilla": "68",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 24,
          "pos": 323,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Rectificativa - Exclusivamente para determinados supuestos de autoliquidación rectificativa por discrepancia de criterio administrativo que no deban incluirse en otras casillas. Otros ajustes [108]",
          "casilla": "108",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 25,
          "pos": 340,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Resultado - Resultado de la autoliquidación ( [66] + [77] - [78] + [68] + [108] ) [69]",
          "casilla": "69",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 26,
          "pos": 357,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Resultado - Resultados a ingresar de anteriores autoliquidaciones o liquidaciones administrativas correspondientes al ejercicio y período objeto de la autoliquidación [70]",
          "casilla": "70",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 27,
          "pos": 374,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Resultado - Devoluciones acordadas por la Agencia Tributaria como consecuencia de la tramitación de anteriores autoliquidaciones correspondientes al ejercicio y período objeto de la autoliquidación [109]",
          "casilla": "109",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 28,
          "pos": 391,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Resultado - Pago a cuenta de entregas de gasolinas, gasóleos y biocarburantes posteriores a la ultimación del régimen de depósito distinto del aduanero atribuible a la Administración del Estado (Suma de la casilla 36 de todos los modelos 319 correspondientes a entregas incluidas en esta autoliquidación) [112]",
          "casilla": "112",
          "constante": null,
          "validacion": "15 enteros y 2 decimales. Nota 2"
        },
        {
          "n": 29,
          "pos": 408,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Resultado - Resultado ( [69] - [70] + [109] - [112] ) [71]",
          "casilla": "71",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 30,
          "pos": 425,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Declaración Sin actividad",
          "casilla": null,
          "constante": null,
          "validacion": "X o blanco"
        },
        {
          "n": 31,
          "pos": 426,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Rectificativa - Autoliquidación rectificativa",
          "casilla": null,
          "constante": null,
          "validacion": "X o blanco"
        },
        {
          "n": 32,
          "pos": 427,
          "lon": 13,
          "tipo": "An",
          "descripcion": "Rectificativa - Número justificante identificativo de la autoliquidación anterior",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 33,
          "pos": 440,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Rectificativa - Como consecuencia de la presentación de la autoliquidación rectificativa solicito dar de baja/modificar la domiciliación efectuada",
          "casilla": null,
          "constante": null,
          "validacion": "X o blanco"
        },
        {
          "n": 34,
          "pos": 441,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Rectificativa - Rectificación - Importe [111]",
          "casilla": "111",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 35,
          "pos": 458,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Rectificativa - Motivo de la rectificación: Rectificaciones (excepto incluidas en el motivo siguiente)",
          "casilla": null,
          "constante": null,
          "validacion": "X o blanco"
        },
        {
          "n": 36,
          "pos": 459,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Rectificativa - Motivo de la rectificación: Discrepancia criterio administrativo",
          "casilla": null,
          "constante": null,
          "validacion": "X o blanco"
        },
        {
          "n": 37,
          "pos": 460,
          "lon": 546,
          "tipo": "An",
          "descripcion": "Reservado para la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 38,
          "pos": 1006,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indicador de fin de registro",
          "casilla": null,
          "constante": "</T30303000>",
          "validacion": "Obligatorio Constante \"</T30303000>\""
        }
      ],
      "total": 1017
    },
    "DP30304": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "Obligatorio Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "303",
          "validacion": "Obligatorio Constante \"303\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "04000",
          "validacion": "Obligatorio Constante \"04000\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "Obligatorio Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "En blanco"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 3,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: B - Código de actividad - Principal",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 7,
          "pos": 16,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: C - Epígrafe IAE - Principal",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 8,
          "pos": 20,
          "lon": 3,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: B - Código de actividad - Otras - 1ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 9,
          "pos": 23,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: C - Epígrafe IAE - Otras - 1ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 10,
          "pos": 27,
          "lon": 3,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: B - Código de actividad - Otras - 2ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 11,
          "pos": 30,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: C - Epígrafe IAE - Otras - 2ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 12,
          "pos": 34,
          "lon": 3,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: B - Código de actividad - Otras - 3ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 13,
          "pos": 37,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: C - Epígrafe IAE - Otras - 3ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 14,
          "pos": 41,
          "lon": 3,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: B - Código de actividad - Otras - 4ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 15,
          "pos": 44,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: C - Epígrafe IAE - Otras - 4ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 16,
          "pos": 48,
          "lon": 3,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: B - Código de actividad - Otras - 5ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 17,
          "pos": 51,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: C - Epígrafe IAE - Otras - 5ª",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 18,
          "pos": 55,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA: D - Marque si ha efectuado operaciones por las que tenga obligación de presentar la declaración anual de operaciones con terceras personas.",
          "casilla": null,
          "constante": null,
          "validacion": "X o blanco"
        },
        {
          "n": 19,
          "pos": 56,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Información de la tributación por razón de territorio: Álava [89]",
          "casilla": "89",
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 20,
          "pos": 61,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Información de la tributación por razón de territorio: Guipuzcoa [90]",
          "casilla": "90",
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 21,
          "pos": 66,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Información de la tributación por razón de territorio: Vizcaya [91]",
          "casilla": "91",
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 22,
          "pos": 71,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Información de la tributación por razón de territorio: Navarra [92]",
          "casilla": "92",
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 23,
          "pos": 76,
          "lon": 5,
          "tipo": "Num",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Información de la tributación por razón de territorio: Territorio común [107]",
          "casilla": "107",
          "constante": null,
          "validacion": "3 enteros y 2 decimales"
        },
        {
          "n": 24,
          "pos": 81,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Operaciones en régimen general [80]",
          "casilla": "80",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 25,
          "pos": 98,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Operaciones en régimen especial del criterio de caja conforme art. 75 LIVA [81]",
          "casilla": "81",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 26,
          "pos": 115,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Entregas intracomunitarias de bienes y servicios [93]",
          "casilla": "93",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 27,
          "pos": 132,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Exportaciones y otras operaciones exentas con derecho a deducción [94]",
          "casilla": "94",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 28,
          "pos": 149,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Operaciones exentas sin derecho a deducción [83]",
          "casilla": "83",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 29,
          "pos": 166,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Operaciones no sujetas por reglas de localización (excepto las incluidas en la casilla 126) [84]",
          "casilla": "84",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 30,
          "pos": 183,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones sujetas con inversión del sujeto pasivo [125]",
          "casilla": "125",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 31,
          "pos": 200,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones no sujetas por reglas de localización acogidas a los regímenes especiales de ventanilla única [126]",
          "casilla": "126",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 32,
          "pos": 217,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - OSS. Operaciones sujetas y acogidas a los regímenes especiales de ventanilla única [127]",
          "casilla": "127",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 33,
          "pos": 234,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones intragrupo valoradas conforme a lo dispuesto en los arts. 78 y 79 LIVA [128]",
          "casilla": "128",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 34,
          "pos": 251,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Operaciones en régimen simplificado [86]",
          "casilla": "86",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 35,
          "pos": 268,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Operaciones en régimen especial de la agricultura, ganadería y pesca [95]",
          "casilla": "95",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 36,
          "pos": 285,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Operaciones realizadas por sujetos pasivos acogidos al régimen especial del recargo de equivalencia [96]",
          "casilla": "96",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 37,
          "pos": 302,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Operaciones en Régimen especial de bienes usados, objetos de arte, antigüedades y objetos de colección [97]",
          "casilla": "97",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 38,
          "pos": 319,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Operaciones en régimen especial de Agencias de Viajes [98]",
          "casilla": "98",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 39,
          "pos": 336,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Entregas de bienes inmuebles, operaciones financieras y relativas al oro de inversión no habituales [79]",
          "casilla": "79",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 40,
          "pos": 353,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Entregas de bienes de inversión [99]",
          "casilla": "99",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 41,
          "pos": 370,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Exclusivamente a cumplimentar en el último periodo por sujetos pasivos exonerados de la Declaración-resumen anual del IVA - Operaciones realizadas en el ejercicio - Total volumen de operaciones ([80]+[81]+[93]+[94]+[83]+[84]+[125]+[126]+[127]+[128]+[86]+[95]+[96]+[97]+[98]-[79]-[99]) [88]",
          "casilla": "88",
          "constante": null,
          "validacion": "15 enteros y 2 decimales"
        },
        {
          "n": 42,
          "pos": 387,
          "lon": 600,
          "tipo": "An",
          "descripcion": "Reservado para la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 43,
          "pos": 987,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indicador de fin de registro",
          "casilla": null,
          "constante": "</T30304000>",
          "validacion": "Obligatorio Constante \"</T30304000>\""
        }
      ],
      "total": 998
    },
    "DP303DID": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página.",
          "casilla": null,
          "constante": "<T",
          "validacion": "Obligatorio Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo.",
          "casilla": null,
          "constante": "303",
          "validacion": "Obligatorio Constante \"303\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 5,
          "tipo": "An",
          "descripcion": "Página.",
          "casilla": null,
          "constante": "DID00",
          "validacion": "Obligatorio Constante \"DID00\""
        },
        {
          "n": 4,
          "pos": 11,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo.",
          "casilla": null,
          "constante": ">",
          "validacion": "Obligatorio Constante \">\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 11,
          "tipo": "An",
          "descripcion": "Devolución. SWIFT-BIC",
          "casilla": null,
          "constante": null,
          "validacion": "Nota 3"
        },
        {
          "n": 6,
          "pos": 23,
          "lon": 34,
          "tipo": "An",
          "descripcion": "Domiciliación/Devolución - IBAN",
          "casilla": null,
          "constante": null,
          "validacion": "Nota 3"
        },
        {
          "n": 7,
          "pos": 57,
          "lon": 70,
          "tipo": "An",
          "descripcion": "Devolución - Banco/Bank name",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 8,
          "pos": 127,
          "lon": 35,
          "tipo": "An",
          "descripcion": "Devolución - Dirección del Banco/ Bank address",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 9,
          "pos": 162,
          "lon": 30,
          "tipo": "An",
          "descripcion": "Devolución - Ciudad/City",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 10,
          "pos": 192,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Devolución - Código País/Country code",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 11,
          "pos": 194,
          "lon": 1,
          "tipo": "Num",
          "descripcion": "Devolución - Marca SEPA",
          "casilla": null,
          "constante": null,
          "validacion": "\"0\", \"1\", \"2\", \"3\" Nota 2, Nota 3"
        },
        {
          "n": 12,
          "pos": 195,
          "lon": 617,
          "tipo": "An",
          "descripcion": "Reservado para la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 13,
          "pos": 812,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indicador de fin de registro",
          "casilla": null,
          "constante": "</T303DID00>",
          "validacion": "Obligatorio Constante \"</T303DID00>\""
        }
      ],
      "total": 823
    }
  }
} as const satisfies { version: string; sha256: string; hojas: Record<string, HojaDr> }
