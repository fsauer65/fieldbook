// Read one rendered page, keeping the English OCR engine and source image offline.
const fs = require('node:fs')
const path = require('node:path')
const create = require('./ocr/tesseract-core-lstm.js')
async function recognize() {
  const engine = await create()
  engine.FS.writeFile('eng.traineddata', fs.readFileSync(path.join(__dirname,'ocr/eng.traineddata')))
  const api = new engine.TessBaseAPI()
  try {
    if (api.Init('.', 'eng', 1)) throw Error('Cannot initialize OCR')
    engine.FS.writeFile('/input', fs.readFileSync(0))
    if (api.SetImageFile(0, 0)) throw Error('Invalid page image')
    process.stdout.write(api.GetUTF8Text())
  } finally { api.End(); engine.destroy(api) }
}
recognize().catch(e=>{console.error(e.message);process.exitCode=1})
