const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const path = require('node:path')
const fs = require('node:fs')

const distPath = path.join(__dirname, '../dist')
const publicPath = app.isPackaged ? distPath : path.join(distPath, '../public')
const isDev = process.env.VITE_DEV_SERVER_URL !== undefined

let win: any = null

function createWindow() {
  win = new BrowserWindow({
    title: 'Generador de Recibos Memory',
    icon: path.join(publicPath, 'icon.ico'),
    width: 1280,
    height: 850,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: true
    },
  })

  win.setMenu(null)

  // Abrir DevTools solo en desarrollo para debugging
  if (isDev) {
    win.webContents.openDevTools()
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(path.join(distPath, 'index.html'))
  }
}

function leerDbfNativo(rutaArchivo: string): any[] {
  const buffer = fs.readFileSync(rutaArchivo)
  if (buffer.length < 32) return []

  const recordCount = buffer.readInt32LE(4)
  const headerLength = buffer.readInt16LE(8)
  const recordLength = buffer.readInt16LE(10)

  const fields: any[] = []
  let currentOffset = 1
  let pos = 32

  while (pos < headerLength && buffer[pos] !== 0x0d) {
    let nameRaw = buffer.toString('latin1', pos, pos + 11)
    const nullIdx = nameRaw.indexOf('\0')
    if (nullIdx !== -1) nameRaw = nameRaw.substring(0, nullIdx)
    const name = nameRaw.trim()

    const type = String.fromCharCode(buffer[pos + 11])
    const length = buffer[pos + 16]

    if (name && length > 0) {
      fields.push({ name, type, length, offset: currentOffset })
    }

    currentOffset += length
    pos += 32
  }

  const records: any[] = []
  for (let i = 0; i < recordCount; i++) {
    const recordStart = headerLength + i * recordLength
    if (recordStart + recordLength > buffer.length) break

    if (buffer[recordStart] === 0x2a) continue

    const record: Record<string, any> = {}
    for (const f of fields) {
      const fStart = recordStart + f.offset
      if (fStart + f.length > buffer.length) continue

      const fBytes = buffer.subarray(fStart, fStart + f.length)
      const rawStr = fBytes.toString('latin1').trim()

      switch (f.type) {
        case 'N':
        case 'F':
          record[f.name] = rawStr === '' ? null : Number(rawStr)
          break
        case 'I':
          record[f.name] = fBytes.length >= 4 ? fBytes.readInt32LE(0) : null
          break
        case 'B':
          record[f.name] = fBytes.length >= 8 ? fBytes.readDoubleLE(0) : null
          break
        case 'Y':
          record[f.name] = fBytes.length >= 8 ? Number(fBytes.readBigInt64LE(0)) / 10000 : null
          break
        case 'L':
          record[f.name] = ['t', 'T', 'y', 'Y', '1'].includes(rawStr)
          break
        case 'D':
          record[f.name] = rawStr
          break
        case 'M':
          record[f.name] = ''
          break
        default:
          record[f.name] = rawStr
      }
    }
    records.push(record)
  }

  return records
}

function leerTablaSiExiste(carpeta: string, nombreTabla: string) {
  try {
    const archivos = fs.readdirSync(carpeta)
    const coincidencia = archivos.find((a: string) => a.toLowerCase() === `${nombreTabla.toLowerCase()}.dbf`)
    if (!coincidencia) return []

    const rutaCompleta = path.join(carpeta, coincidencia)
    const stats = fs.statSync(rutaCompleta)
    if (stats.size < 32) return []

    return leerDbfNativo(rutaCompleta)
  } catch (err: any) {
    return []
  }
}

function obtenerValorPorNombre(record: any, nombres: string[]): any {
  const clave = Object.keys(record).find((key) => nombres.includes(key.toUpperCase()))
  return clave ? record[clave] : undefined
}

async function generarPdfReciboEnUnaPagina(webContents: any): Promise<Buffer> {
  const estiloOriginal = await webContents.executeJavaScript(`(() => {
    const recibo = document.getElementById('area-recibo')
    if (!recibo) return null

    const estilo = recibo.getAttribute('style')
    recibo.style.setProperty('width', '756px', 'important')
    recibo.style.setProperty('max-width', '756px', 'important')
    recibo.style.setProperty('padding', '0', 'important')
    recibo.style.setProperty('margin', '0', 'important')
    recibo.style.setProperty('border', '0', 'important')
    recibo.style.setProperty('box-shadow', 'none', 'important')
    recibo.style.setProperty('zoom', '1', 'important')

    const alto = recibo.getBoundingClientRect().height
    const escala = Math.min(1, 1020 / Math.max(alto, 1))
    recibo.style.setProperty('zoom', String(escala), 'important')
    return estilo
  })()`)

  try {
    return await webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: { top: 0.2, bottom: 0.2, left: 0.2, right: 0.2 }
    })
  } finally {
    if (estiloOriginal !== null) {
      await webContents.executeJavaScript(`(() => {
        const recibo = document.getElementById('area-recibo')
        if (recibo) recibo.setAttribute('style', ${JSON.stringify(estiloOriginal)})
      })()`)
    }
  }
}

ipcMain.handle('dialog:seleccionarCarpeta', async () => {
  if (!win) return null
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Seleccionar Carpeta de la Empresa en Memory',
    properties: ['openDirectory']
  })
  if (canceled || filePaths.length === 0) return null
  return filePaths[0]
})

ipcMain.handle('empresa:cargarDatos', async (_: any, rutaCarpeta: string) => {
  try {
    const tablasDbf = fs.readdirSync(rutaCarpeta)
      .filter((archivo: string) => archivo.toLowerCase().endsWith('.dbf'))
      .sort()
    const tablasRelevantes = tablasDbf.filter((archivo: string) =>
      /^(empleado|activeemp|activida|categori|concepto|liquidac|movimien|empresa|provincia|ctasbanc)\.dbf$/i.test(archivo)
    )
    console.debug('[DBF] Tablas relevantes disponibles:', tablasRelevantes)

    const empresa = leerTablaSiExiste(rutaCarpeta, 'empresa')
    const liquidaciones = leerTablaSiExiste(rutaCarpeta, 'liquidac')
    const empleadosPrincipales = leerTablaSiExiste(rutaCarpeta, 'empleado')
    const empleados = empleadosPrincipales.length > 0
      ? empleadosPrincipales
      : leerTablaSiExiste(rutaCarpeta, 'activeemp')
    const actividades = leerTablaSiExiste(rutaCarpeta, 'activida')
    const categorias = leerTablaSiExiste(rutaCarpeta, 'categori')
    const provincias = leerTablaSiExiste(rutaCarpeta, 'provincia')
    const ctasbanc = leerTablaSiExiste(rutaCarpeta, 'ctasbanc')
    const conceptosreales = leerTablaSiExiste(rutaCarpeta, 'concepto')

    console.log('[DBF] Campos de categori.dbf:', categorias[0] ? Object.keys(categorias[0]) : [])
    console.log('[DBF] Muestra de categori.dbf:', categorias.slice(0, 5))
    console.log('[DBF] Campos de empleado.dbf:', empleados[0] ? Object.keys(empleados[0]) : [])
    console.log('[DBF] Muestra de campos de empleado:', empleados.slice(0, 5).map((empleado: any) => {
      const datosRelacionados: Record<string, any> = {}
      Object.keys(empleado)
        .filter((clave) => /cat|cargo|puesto|escala|nivel|conven|tca|af_ca/i.test(clave))
        .forEach((clave) => { datosRelacionados[clave] = empleado[clave] })
      return { legajo: empleado.EM_CODIGO, datosRelacionados }
    }))
    console.log('[DBF] Valores de categoría por legajo:', empleados.map((empleado: any) => ({
      legajo: empleado.EM_CODIGO,
      TCA_CODIGO: empleado.TCA_CODIGO,
      EM_AF_CA: empleado.EM_AF_CA,
      EM_CACOD: empleado.EM_CACOD,
      EM_CODCAT: empleado.EM_CODCAT,
    })).slice(0, 20))

    const normalizarCodigoCategoria = (valor: any): string => String(valor ?? '').trim()
    const categoriasPorCodigo: Record<string, string> = {}
    const basicosPorCodigo: Record<string, number> = {}
    categorias.forEach((categoria: any) => {
      const codigo = obtenerValorPorNombre(categoria, ['CA_CODIGO'])
      const nombre = obtenerValorPorNombre(categoria, ['CA_NOMBRE'])
      const monto = Number(obtenerValorPorNombre(categoria, ['CA_MONTO'])) || 0
      const claveCodigo = normalizarCodigoCategoria(codigo).toUpperCase()
      const descripcion = String(nombre ?? '').trim()
      if (claveCodigo) {
        if (descripcion) categoriasPorCodigo[claveCodigo] = descripcion
        basicosPorCodigo[claveCodigo] = monto
      }
    })

    const actividadesPorEmpleado: Record<string, { fechaIngreso: any; fechaIngresoReconocida: any; codigoCategoria: any }> = {}
    actividades.forEach((actividad: any) => {
      const codigoEmpleado = obtenerValorPorNombre(actividad, ['EM_CODIGO', 'AC_CODIGO', 'AC_CODIGOEMPLEADO', 'CODIGO', 'LEGAJO'])
      const claveEmpleado = String(codigoEmpleado ?? '').trim()
      if (!claveEmpleado) return

      actividadesPorEmpleado[claveEmpleado] = {
        fechaIngreso: obtenerValorPorNombre(actividad, ['AC_FECHING', 'AC_FECHAING', 'FECHAING', 'FECHA_INGRESO']),
        fechaIngresoReconocida: obtenerValorPorNombre(actividad, ['AC_FINGREC', 'AC_FECHINGREC', 'AC_FECHAINGREC', 'FECHA_INGRESO_RECONOCIDA']),
        codigoCategoria: obtenerValorPorNombre(actividad, ['CA_CODIGO']),
      }
    })
    console.debug('[DBF] Activida: registros asociados a empleados:', Object.keys(actividadesPorEmpleado).length)

    const empleadosConCategoria = empleados.map((empleado: any) => {
      const claveEmpleado = String(obtenerValorPorNombre(empleado, ['EM_CODIGO', 'AC_CODIGO']) ?? '').trim()
      const actividad = actividadesPorEmpleado[claveEmpleado]
      const codigoCategoriaEmpleado = obtenerValorPorNombre(empleado, ['EM_AF_CA', 'EM_CATEG', 'EM_CATEGOR', 'EM_CATEGORIA', 'EM_CODCAT', 'EM_CODCATEG', 'EM_CODCATEGORIA', 'EM_CACOD', 'EM_CACODIGO', 'EM_CA_COD', 'EM_CA_CODIGO', 'EM_CATEGO', 'TCA_CODIGO'])
      const codigoCategoria = String(actividad?.codigoCategoria ?? codigoCategoriaEmpleado ?? '').trim()
      const codigoNormalizado = normalizarCodigoCategoria(codigoCategoria).toUpperCase()
      return {
        ...empleado,
        CATEGORIA_CODIGO: codigoCategoria,
        CATEGORIA_CAMPO: actividad?.codigoCategoria ? 'ACTIVIDA.CA_CODIGO' : codigoCategoriaEmpleado ? 'EMPLEADO' : '',
        CATEGORIA_NOMBRE: categoriasPorCodigo[codigoNormalizado] || 'S/D',
        CATEGORIA_BASICO: basicosPorCodigo[codigoNormalizado] || 0,
        FECHA_INGRESO_AUTOMATICA: actividad?.fechaIngreso ?? '',
        FECHA_INGRESO_RECONOCIDA_AUTOMATICA: actividad?.fechaIngresoReconocida ?? ''
      }
    })

    const empleado74 = empleadosConCategoria.find((empleado: any) => String(empleado.EM_CODIGO).trim() === '74')
    console.log('[DBF] Categoría legajo 74:', empleado74
      ? { TCA_CODIGO: empleado74.TCA_CODIGO, CATEGORIA_CODIGO: empleado74.CATEGORIA_CODIGO, CATEGORIA_NOMBRE: empleado74.CATEGORIA_NOMBRE }
      : 'No encontrado')

    return {
      exito: true,
      empresa: empresa[0] || null,
      liquidaciones,
      empleados: empleadosConCategoria,
      categorias,
      conceptos: conceptosreales,
      provincias,
      bancos: ctasbanc
    }
  } catch (error: any) {
    return { exito: false, error: error.message }
  }
})

ipcMain.handle('empresa:obtenerMovimientos', async (_: any, { rutaCarpeta, idLiquidacion }: { rutaCarpeta: string; idLiquidacion: number }) => {
  try {
    const movimientos = leerTablaSiExiste(rutaCarpeta, 'movimien')
    const filtrados = movimientos.filter((m: any) => m.IN_IDENTIF === idLiquidacion)
    return { exito: true, movimientos: filtrados }
  } catch (error: any) {
    return { exito: false, error: error.message }
  }
})

ipcMain.handle('recibo:guardarPdf', async (event: any, nombreSugerido: string) => {
  if (!win) return false
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Guardar Recibo de Sueldo',
    defaultPath: nombreSugerido,
    filters: [{ name: 'Documentos PDF', extensions: ['pdf'] }]
  })
  if (canceled || !filePath) return false

  try {
    const data = await generarPdfReciboEnUnaPagina(event.sender)
    fs.writeFileSync(filePath, data)
    return true
  } catch (error) {
    return false
  }
})

ipcMain.handle('dialog:seleccionarCarpetaDestino', async () => {
  if (!win) return null
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Seleccionar Carpeta para Guardar Recibos en Lote',
    properties: ['openDirectory']
  })
  if (canceled || filePaths.length === 0) return null
  return filePaths[0]
})

ipcMain.handle('recibo:guardarPdfSilencioso', async (event: any, { rutaDestino, nombreArchivo }: { rutaDestino: string; nombreArchivo: string }) => {
  try {
    const rutaCompleta = path.join(rutaDestino, nombreArchivo)
    const data = await generarPdfReciboEnUnaPagina(event.sender)
    fs.writeFileSync(rutaCompleta, data)
    return true
  } catch (error) {
    return false
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
    win = null
  }
})

app.whenReady().then(createWindow)