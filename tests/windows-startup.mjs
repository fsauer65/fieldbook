// Run with the packaged node.exe from a disposable Windows USB kit.
// Redirect both startup locations to a fresh scratch folder before any action.
import assert from 'node:assert/strict'
import {mkdtemp, mkdir, rm, stat} from 'node:fs/promises'
import {join, dirname, resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'

assert.equal(process.platform,'win32')
const core=dirname(process.execPath)
const root=resolve(core,'../../../../..')
assert.equal(core,join(root,'Runtime','win-'+process.arch,'resources','app','core'))
const {windowsStartup}=await import(pathToFileURL(join(core,'startup-windows.js')))
const scratch=await mkdtemp(join(tmpdir(),'fieldbook-startup-'))
process.env.FIELD_ARCHIVES=join(root,'Archives')
process.env.LOCALAPPDATA=join(scratch,'Local')
process.env.APPDATA=join(scratch,'Roaming')
const startup=join(process.env.APPDATA,'Microsoft','Windows','Start Menu','Programs','Startup')
const link=join(startup,'Fieldbook USB.lnk')
try{
 await mkdir(startup,{recursive:true})
 const initial=await windowsStartup('status')
 console.log('USB status',initial)
 assert.deepEqual(initial,{available:true,enabled:false,installed:false})
 const enabled=await windowsStartup('enable')
 assert.deepEqual(enabled,{available:true,enabled:true,installed:true})
 assert.ok((await stat(link)).size>0)
 console.log('Created test shortcut in scratch directory')
}finally{
 await windowsStartup('disable')
 await assert.rejects(stat(link),{code:'ENOENT'})
 await rm(scratch,{recursive:true})
}
console.log('Windows startup checks passed')
