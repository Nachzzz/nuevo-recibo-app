import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { cargarDatosEmpresa, obtenerMovimientos } from '../electron/empresaLoader'
import { construirMapaConceptos, procesarLiquidacionEmpleado, DatosReciboProcesados, ConceptoRecibo } from '../src/utils/reciboMapper'
import { construirMapaBancos, normalizarBanco } from '../src/utils/bancos'
import { obtenerCuitEmpresa, resolverPerfil, validarPerfiles } from '../src/utils/perfiles'

interface CasoRegresion {
  nombre: string
  carpeta: string
  idLiquidacion: number
  archivoPerfiles?: string
  perfilEsperado?: string
  opciones?: Record<string, any>
  netosEsperados?: Record<string, number>
  toleranciaNeto?: number
}

const carpetaCasos = path.join(process.cwd(), 'tests', 'casos')
const actualizarGolden = process.env.ACTUALIZAR_GOLDEN === '1'

const r4 = (n: number) => Math.round((Number(n) || 0) * 10000) / 10000

const proyectarConceptos = (conceptos: ConceptoRecibo[]) =>
  conceptos.map((c) => ({ codigo: c.codigo, descripcion: c.descripcion, cantidad: r4(c.cantidad), base: r4(c.base), total: r4(c.total) }))

const proyectar = (d: DatosReciboProcesados) => ({
  lugarPago: d.lugarPago,
  haberes: proyectarConceptos(d.haberes),
  descuentos: proyectarConceptos(d.descuentos),
  contribucionesEmpleador: proyectarConceptos(d.contribucionesEmpleador),
  totalHaberesRemunerativos: r4(d.totalHaberesRemunerativos),
  totalHaberesNoRemunerativos: r4(d.totalHaberesNoRemunerativos),
  totalHaberes: r4(d.totalHaberes),
  totalDescuentos: r4(d.totalDescuentos),
  netoAPercibir: r4(d.netoAPercibir),
  basicoConvenio: r4(d.basicoConvenio),
  etiquetaCuotaSindicato: d.etiquetaCuotaSindicato,
  cuotaSindicato: r4(d.cuotaSindicato),
  subtotalContribucionesEmpleador: r4(d.subtotalContribucionesEmpleador),
  costoTotalEmpleador: r4(d.costoTotalEmpleador),
  cargasSociales: JSON.parse(JSON.stringify(d.cargasSociales, (_k, v) => typeof v === 'number' ? r4(v) : v)),
})

const casos = fs.existsSync(carpetaCasos)
  ? fs.readdirSync(carpetaCasos).filter((a) => a.endsWith('.caso.json'))
  : []

if (casos.length === 0) {
  test('regresión de recibos', (t) => { t.skip(`No hay casos en ${carpetaCasos}`) })
}

for (const archivoCaso of casos) {
  const caso: CasoRegresion = JSON.parse(fs.readFileSync(path.join(carpetaCasos, archivoCaso), 'utf8'))
  const rutaGolden = path.join(carpetaCasos, archivoCaso.replace(/\.caso\.json$/, '.golden.json'))

  test(caso.nombre, (t) => {
    if (!fs.existsSync(caso.carpeta)) {
      t.skip(`No existe la carpeta de la base: ${caso.carpeta}`)
      return
    }

    const datos = cargarDatosEmpresa(caso.carpeta)
    const liquidacion = datos.liquidaciones.find((l: any) => l.IN_IDENTIF === caso.idLiquidacion)
    assert.ok(liquidacion, `No existe la liquidación ${caso.idLiquidacion}`)

    const movimientos = obtenerMovimientos(caso.carpeta, caso.idLiquidacion)
    assert.ok(movimientos.length > 0, 'La liquidación no tiene movimientos')

    const perfiles = caso.archivoPerfiles ? JSON.parse(fs.readFileSync(path.resolve(process.cwd(), caso.archivoPerfiles), 'utf8').replace(/^\uFEFF/, '')) : []
    const listaPerfiles = Array.isArray(perfiles) ? perfiles : perfiles.perfiles
    assert.deepStrictEqual(validarPerfiles(listaPerfiles), [])
    const perfil = resolverPerfil(obtenerCuitEmpresa(datos.empresa), listaPerfiles)
    if (caso.perfilEsperado) assert.equal(perfil.id, caso.perfilEsperado)

    const conceptosMap = construirMapaConceptos(datos.conceptos)
    const bancosPorCodigo = construirMapaBancos(datos.bancos.map(normalizarBanco).filter((b) => b.valor.length > 0))
    const legajos = Array.from(new Set(movimientos.map((m: any) => String(m.EM_CODIGO).trim())))
      .sort((a, b) => Number(a) - Number(b))

    const resultado: Record<string, ReturnType<typeof proyectar>> = {}
    for (const legajo of legajos) {
      const empleado = datos.empleados.find((e: any) => String(e.EM_CODIGO).trim() === legajo)
      const recibo = procesarLiquidacionEmpleado(
        movimientos,
        legajo,
        conceptosMap,
        empleado,
        liquidacion.IN_FECHA,
        { ...perfil.valoresPorDefecto, ...caso.opciones, tipoLiquidacion: liquidacion.IN_ABREVIA, bancosPorCodigo, perfil },
      )
      resultado[legajo] = proyectar(recibo)
    }

    const tolerancia = caso.toleranciaNeto ?? 0.02
    for (const [legajo, esperado] of Object.entries(caso.netosEsperados || {})) {
      assert.ok(resultado[legajo], `El legajo ${legajo} no está en la liquidación`)
      const diferencia = Math.abs(resultado[legajo].netoAPercibir - esperado)
      assert.ok(diferencia <= tolerancia, `Legajo ${legajo}: neto ${resultado[legajo].netoAPercibir} vs esperado ${esperado} (dif ${diferencia.toFixed(2)})`)
    }

    if (actualizarGolden || !fs.existsSync(rutaGolden)) {
      fs.writeFileSync(rutaGolden, JSON.stringify(resultado, null, 2) + '\n', 'utf8')
      t.diagnostic(`Golden ${actualizarGolden ? 'actualizado' : 'creado'}: ${rutaGolden}`)
      return
    }

    const golden = JSON.parse(fs.readFileSync(rutaGolden, 'utf8'))
    assert.deepStrictEqual(resultado, golden)
  })
}

test('perfiles: las reglas de una empresa no afectan a otra', () => {
  const cuitA = '30000000001'
  const cuitB = '30000000002'
  const perfiles = [
    { id: 'empresa-a', nombre: 'Empresa A', cuits: [cuitA], legajosAsimra: [8], noRemunerativos: { rangos: [], codigos: [] } },
    { id: 'empresa-b', nombre: 'Empresa B', cuits: [cuitB], legajosAsimra: [], etiquetasDescuentos: { '7050': 'Cuota Gremial' } },
  ]
  assert.deepStrictEqual(validarPerfiles(perfiles), [])
  assert.deepStrictEqual(validarPerfiles([...perfiles, { id: 'dup', cuits: [cuitA] }]).length, 1)

  const perfilA = resolverPerfil(cuitA, perfiles)
  const perfilB = resolverPerfil('30-00000000-2', perfiles)
  const perfilOtra = resolverPerfil('30999999999', perfiles)
  assert.equal(perfilA.id, 'empresa-a')
  assert.equal(perfilB.id, 'empresa-b')
  assert.equal(perfilOtra.id, 'base')

  const movimientos = [
    { EM_CODIGO: '8', CO_CODIGO: 1, MV_TOTALPE: 1000, MV_VALORPE: 1000, MV_CANTIDA: 1 },
    { EM_CODIGO: '8', CO_CODIGO: 2200, MV_TOTALPE: 100, MV_VALORPE: 100, MV_CANTIDA: 1 },
    { EM_CODIGO: '8', CO_CODIGO: 5900, MV_TOTALPE: 20, MV_VALORPE: 1000, MV_CANTIDA: 0.02 },
    { EM_CODIGO: '8', CO_CODIGO: 7050, MV_TOTALPE: 20, MV_VALORPE: 1000, MV_CANTIDA: 0.02 },
  ]
  const conceptos = { '1': 'Sueldo', '2200': 'Suma Fija', '5900': 'Cuota sindical', '7050': 'Sindicato' }
  const procesar = (perfil: typeof perfilA) =>
    procesarLiquidacionEmpleado(movimientos, '8', conceptos, {}, '20261130', { perfil })

  const a = procesar(perfilA)
  const b = procesar(perfilB)
  const otra = procesar(perfilOtra)

  assert.equal(a.descuentos.find((d) => d.codigo === '5900')?.descripcion, 'ASIMRA')
  assert.equal(b.descuentos.find((d) => d.codigo === '5900')?.descripcion, 'Sindicato')
  assert.equal(otra.descuentos.find((d) => d.codigo === '5900')?.descripcion, 'ASIMRA')

  assert.equal(a.totalHaberesNoRemunerativos, 0)
  assert.equal(b.totalHaberesNoRemunerativos, 100)
  assert.equal(otra.totalHaberesNoRemunerativos, 100)

  assert.equal(b.descuentos.find((d) => d.codigo === '7050')?.descripcion, 'Cuota Gremial')
  assert.equal(a.descuentos.find((d) => d.codigo === '7050')?.descripcion, 'Sindicato 2%')

  for (const r of [a, b, otra]) assert.equal(r.netoAPercibir, 1100 - 40)
})