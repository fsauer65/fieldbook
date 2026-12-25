// Code is loaded only from the signed bundle. Data paths follow the USB volume.
import {existsSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
const archives=resolve(process.env.FIELD_ARCHIVES||'runtime/archives')
const outside=join(archives,'Data')
export const data=existsSync(outside)?outside:resolve('runtime')
export const guides=data===outside?join(data,'guides'):resolve('library')
export const mapsRoot=existsSync(join(archives,'Maps','ready'))?join(archives,'Maps'):data
export const area=existsSync(join(mapsRoot,'region.json'))?JSON.parse(readFileSync(join(mapsRoot,'region.json'),'utf8')):null
