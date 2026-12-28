import {resolve} from 'node:path'
const win=process.platform==='win32'
export const readerPath=win?resolve('runtime/reader/python.exe'):'runtime/reader/bin/python3'
export const routerPath=process.env.FIELD_TILE_ROUTER||(win?resolve('runtime/roads/valhalla_service.exe'):'runtime/roads/router')
export const completionPath=win?resolve('runtime/bin/llama-completion.exe'):'runtime/bin/llama-completion'
