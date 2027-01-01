// supabase/functions/_shared/impuestos/drRetenciones.ts
//
// NO SE TOCA A MANO: lo escribe scripts/conta/impuestos/retenciones.mjs desde
// docs/conta/referencia/dr111-115.json (y este, desde los Excel oficiales de la AEAT del 111 y del 115).

import type { HojaDr } from './dr390e26.ts'

export interface DisenoRetenciones { version: string; sha256: string; cabecera: HojaDr; pagina: HojaDr }

export const DR_RETENCIONES: Readonly<Record<'111' | '115', DisenoRetenciones>> = {
  "111": {
    "version": "1.8",
    "sha256": "5f65e85078360f576b3a80a8b4dda54eaa752b410f1e2ea00b52ec5a84d5edff",
    "cabecera": {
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
          "constante": "111",
          "validacion": "\"111\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Constante.",
          "casilla": null,
          "constante": "0",
          "validacion": "\"0\""
        },
        {
          "n": 4,
          "pos": 7,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Ejercicio devengo. (AAAA)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 5,
          "pos": 11,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Período. (PP)",
          "casilla": null,
          "constante": null,
          "validacion": "\"01\" ... \"12\" o \"1T\" … \"4T\""
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 5,
          "tipo": "An",
          "descripcion": "Constante.",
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
          "descripcion": "Constante. </T1110+Ejercicio+periodo+0000>",
          "casilla": null,
          "constante": "</T1110AAAAPP0000>",
          "validacion": "\"</T1110AAAAPP0000>\""
        }
      ],
      "total": null
    },
    "pagina": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página",
          "casilla": null,
          "constante": "<T",
          "validacion": "Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo",
          "casilla": null,
          "constante": "111",
          "validacion": "Constante \"111\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Página",
          "casilla": null,
          "constante": "01",
          "validacion": "Constante \"01\""
        },
        {
          "n": 4,
          "pos": 8,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo",
          "casilla": null,
          "constante": "000>",
          "validacion": "Constante \"000>\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Indicador de página complementaria",
          "casilla": null,
          "constante": null,
          "validacion": "En blanco"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Tipo de declaración",
          "casilla": null,
          "constante": null,
          "validacion": "Ver nota"
        },
        {
          "n": 7,
          "pos": 14,
          "lon": 9,
          "tipo": "An",
          "descripcion": "Identificación. Sujeto pasivo. NIF",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 8,
          "pos": 23,
          "lon": 60,
          "tipo": "An",
          "descripcion": "Identificación. Sujeto pasivo. Denominación o Apellidos",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 9,
          "pos": 83,
          "lon": 20,
          "tipo": "An",
          "descripcion": "Identificación. Sujeto pasivo. Nombre",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 10,
          "pos": 103,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Devengo. Ejercicio",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 11,
          "pos": 107,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Devengo. Periodo",
          "casilla": null,
          "constante": null,
          "validacion": "\"01\" ... \"12\" o \"1T\" … \"4T\""
        },
        {
          "n": 12,
          "pos": 109,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "Rendim. del trabajo - Rendimientos dinerarios - Nº de perceptores",
          "casilla": "01",
          "constante": null,
          "validacion": null
        },
        {
          "n": 13,
          "pos": 117,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Rendim. del trabajo - Rendimientos dinerarios - Importe percepciones",
          "casilla": "02",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 14,
          "pos": 134,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Rendim. del trabajo - Rendimientos dinerarios - Importe retenciones",
          "casilla": "03",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 15,
          "pos": 151,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "Rendim. del trabajo - Rendimientos en especie- Nº de perceptores",
          "casilla": "04",
          "constante": null,
          "validacion": null
        },
        {
          "n": 16,
          "pos": 159,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Rendim. del trabajo - Rendimientos en especie- Valor percepciones en especie",
          "casilla": "05",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 17,
          "pos": 176,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Rendim. del trabajo - Rendimientos en especie- Importe ingresos a cuenta",
          "casilla": "06",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 18,
          "pos": 193,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "Rendim. actividades económicas - Rendimientos dinerarios -Nº de perceptores",
          "casilla": "07",
          "constante": null,
          "validacion": null
        },
        {
          "n": 19,
          "pos": 201,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Rendim. actividades económicas - Rendimientos dinerarios -Importe percepciones",
          "casilla": "08",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 20,
          "pos": 218,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Rendim. actividades económicas - Rendimientos dinerarios -Importe retenciones",
          "casilla": "09",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 21,
          "pos": 235,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "Rendim. actividades económicas - Rendimientos en especie -Nº de perceptores",
          "casilla": "10",
          "constante": null,
          "validacion": null
        },
        {
          "n": 22,
          "pos": 243,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Rendim. actividades económicas - Rendimientos en especie-Valor percepciones en especie",
          "casilla": "11",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 23,
          "pos": 260,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Rendim. actividades económicas - Rendimientos en especie- Importe de los ingresos a cuenta",
          "casilla": "12",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 24,
          "pos": 277,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "Premios- Premios dinerarios - Nº de perceptores",
          "casilla": "13",
          "constante": null,
          "validacion": null
        },
        {
          "n": 25,
          "pos": 285,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Premios - Premios dinerarios - Importe de las percepciones",
          "casilla": "14",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 26,
          "pos": 302,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Premios - Premios dinerarios - Importe de las retenciones",
          "casilla": "15",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 27,
          "pos": 319,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "Premios - Premios en especie - Nº de perceptores",
          "casilla": "16",
          "constante": null,
          "validacion": null
        },
        {
          "n": 28,
          "pos": 327,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Premios - Premios en especie - Valor percepciones en especie",
          "casilla": "17",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 29,
          "pos": 344,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Premios - Premios en especie - Importe de los ingresos a cuenta",
          "casilla": "18",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 30,
          "pos": 361,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "Ganancias patrim. Aprovecham. Forestales - Percep. dinerarias - Nº perceptores",
          "casilla": "19",
          "constante": null,
          "validacion": null
        },
        {
          "n": 31,
          "pos": 369,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Ganancias patrim. Aprovecham. Forestales - Percep. dinerarias - Importe percepciones",
          "casilla": "20",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 32,
          "pos": 386,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Ganancias patrim. Aprovecham. Forestales - Percep. dinerarias - Importe retenciones",
          "casilla": "21",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 33,
          "pos": 403,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "Ganancias patrim. Aprovecham. Forestales - Percep. en especie - Nº perceptores",
          "casilla": "22",
          "constante": null,
          "validacion": null
        },
        {
          "n": 34,
          "pos": 411,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Ganancias patrim. Aprovecham. Forestales - Percep. en especie - Importe percepciones",
          "casilla": "23",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 35,
          "pos": 428,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Ganancias patrim. Aprovecham. Forestales - Percep. en especie - Importe ingresos a cuenta",
          "casilla": "24",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 36,
          "pos": 445,
          "lon": 8,
          "tipo": "Num",
          "descripcion": "Contraprest. cesión dchos. imagen - Nº de perceptores -",
          "casilla": "25",
          "constante": null,
          "validacion": null
        },
        {
          "n": 37,
          "pos": 453,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Contraprest. cesión dchos. imagen - Contraprestaciones satisfechas",
          "casilla": "26",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 38,
          "pos": 470,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Contraprest. cesión dchos. imagen - Importe de los ingresos a cuenta",
          "casilla": "27",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 39,
          "pos": 487,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Total liquidación - Suma retenciones e ingresos a cuenta",
          "casilla": "28",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 40,
          "pos": 504,
          "lon": 17,
          "tipo": "N",
          "descripcion": "Total liquidación - Resultado de anteriores declaraciones",
          "casilla": "29",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 41,
          "pos": 521,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Total liquidación - Resultado a ingresar",
          "casilla": "30",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 42,
          "pos": 538,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Declaración complementaria",
          "casilla": null,
          "constante": null,
          "validacion": "\"X\" o blanco"
        },
        {
          "n": 43,
          "pos": 539,
          "lon": 13,
          "tipo": "An",
          "descripcion": "Número de justificante de la declaración anterior",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 44,
          "pos": 552,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Reservado. Administración presentando declaración de Colegio Concertado (CC)",
          "casilla": null,
          "constante": null,
          "validacion": "\"X\" o blanco"
        },
        {
          "n": 45,
          "pos": 553,
          "lon": 34,
          "tipo": "An",
          "descripcion": "Domiciliación - IBAN",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 46,
          "pos": 587,
          "lon": 389,
          "tipo": "An",
          "descripcion": "Reservado para la Administración",
          "casilla": null,
          "constante": null,
          "validacion": "En blanco"
        },
        {
          "n": 47,
          "pos": 976,
          "lon": 13,
          "tipo": "An",
          "descripcion": "Reservado para el sello electrónico de la AEAT",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 48,
          "pos": 989,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Indicador de fin de registro",
          "casilla": null,
          "constante": "</T11101000>",
          "validacion": "Constante \"</T11101000>\""
        }
      ],
      "total": 1000
    }
  },
  "115": {
    "version": "1.3",
    "sha256": "d0b4c2cb344fe2d4b91a082bc85cc7906e383be792134504ddaedd0dc8bb2694",
    "cabecera": {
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
          "constante": "115",
          "validacion": "\"115\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Constante.",
          "casilla": null,
          "constante": "0",
          "validacion": "\"0\""
        },
        {
          "n": 4,
          "pos": 7,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Ejercicio devengo. (AAAA)",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 5,
          "pos": 11,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Período. (PP)",
          "casilla": null,
          "constante": null,
          "validacion": "\"01\" ... \"12\" o \"1T\" … \"4T\""
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 5,
          "tipo": "An",
          "descripcion": "Constante.",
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
          "descripcion": "Constante. </T1150+Ejercicio+periodo+0000>",
          "casilla": null,
          "constante": "</T1150AAAAPP0000>",
          "validacion": "\"</T1150AAAAPP0000>\""
        }
      ],
      "total": null
    },
    "pagina": {
      "campos": [
        {
          "n": 1,
          "pos": 1,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Inicio del identificador de modelo y página",
          "casilla": null,
          "constante": "<T",
          "validacion": "Constante \"<T\""
        },
        {
          "n": 2,
          "pos": 3,
          "lon": 3,
          "tipo": "Num",
          "descripcion": "Modelo",
          "casilla": null,
          "constante": "115",
          "validacion": "Constante \"115\""
        },
        {
          "n": 3,
          "pos": 6,
          "lon": 2,
          "tipo": "Num",
          "descripcion": "Página",
          "casilla": null,
          "constante": "01",
          "validacion": "Constante \"01\""
        },
        {
          "n": 4,
          "pos": 8,
          "lon": 4,
          "tipo": "An",
          "descripcion": "Fin de identificador de modelo",
          "casilla": null,
          "constante": "000>",
          "validacion": "Constante \"000>\""
        },
        {
          "n": 5,
          "pos": 12,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Reservado página complementaria",
          "casilla": null,
          "constante": null,
          "validacion": "Blanco o C"
        },
        {
          "n": 6,
          "pos": 13,
          "lon": 1,
          "tipo": "A",
          "descripcion": "Tipo de declaración",
          "casilla": null,
          "constante": null,
          "validacion": "Ver nota 1"
        },
        {
          "n": 7,
          "pos": 14,
          "lon": 9,
          "tipo": "An",
          "descripcion": "Identificación. Sujeto pasivo. NIF",
          "casilla": null,
          "constante": null,
          "validacion": "obligatorio"
        },
        {
          "n": 8,
          "pos": 23,
          "lon": 60,
          "tipo": "An",
          "descripcion": "Identificación. Sujeto pasivo. Razón o denominación social/Apellidos",
          "casilla": null,
          "constante": null,
          "validacion": "obligatorio"
        },
        {
          "n": 9,
          "pos": 83,
          "lon": 20,
          "tipo": "An",
          "descripcion": "Identificación. Sujeto pasivo. Nombre",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 10,
          "pos": 103,
          "lon": 4,
          "tipo": "Num",
          "descripcion": "Identificación. Ejercicio",
          "casilla": null,
          "constante": null,
          "validacion": "obligatorio"
        },
        {
          "n": 11,
          "pos": 107,
          "lon": 2,
          "tipo": "An",
          "descripcion": "Identificación. Periodo",
          "casilla": null,
          "constante": null,
          "validacion": "obligatorio \"01\" ... \"12\" o \"1T\" … \"4T\""
        },
        {
          "n": 12,
          "pos": 109,
          "lon": 15,
          "tipo": "Num",
          "descripcion": "Retenciones e ingresos a cuenta. Número perceptores [01]",
          "casilla": "01",
          "constante": null,
          "validacion": null
        },
        {
          "n": 13,
          "pos": 124,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Retenciones e ingresos a cuenta. Base retenciones e ingresos a cuenta [02]",
          "casilla": "02",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 14,
          "pos": 141,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Retenciones e ingresos a cuenta. Retenciones e ingresos a cuenta [03]",
          "casilla": "03",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 15,
          "pos": 158,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Retenciones e ingresos a cuenta. Resultado anteriores declaraciones [04]",
          "casilla": "04",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 16,
          "pos": 175,
          "lon": 17,
          "tipo": "Num",
          "descripcion": "Retenciones e ingresos a cuenta. Resultado a ingresar [03] - [04]",
          "casilla": "05",
          "constante": null,
          "validacion": "[quince enteros + dos decimales]"
        },
        {
          "n": 17,
          "pos": 192,
          "lon": 1,
          "tipo": "An",
          "descripcion": "Declaración complementaria.",
          "casilla": null,
          "constante": null,
          "validacion": "blanco o \"X\""
        },
        {
          "n": 18,
          "pos": 193,
          "lon": 13,
          "tipo": "An",
          "descripcion": "Número de justificante de la declaración anterior",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 19,
          "pos": 206,
          "lon": 34,
          "tipo": "An",
          "descripcion": "Domiciliación IBAN",
          "casilla": null,
          "constante": null,
          "validacion": null
        },
        {
          "n": 20,
          "pos": 240,
          "lon": 236,
          "tipo": "An",
          "descripcion": "Reservado AEAT",
          "casilla": null,
          "constante": null,
          "validacion": "En blanco"
        },
        {
          "n": 21,
          "pos": 476,
          "lon": 13,
          "tipo": "An",
          "descripcion": "Reservado para la Administración. Sello electronico",
          "casilla": null,
          "constante": null,
          "validacion": "En blanco"
        },
        {
          "n": 22,
          "pos": 489,
          "lon": 12,
          "tipo": "An",
          "descripcion": "Identificador de fin de registro.",
          "casilla": null,
          "constante": "</T11501000>",
          "validacion": "obligatorio Constante \"</T11501000>\""
        }
      ],
      "total": 500
    }
  }
}
