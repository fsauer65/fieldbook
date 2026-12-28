// Run with the kit's Node and FIELD_TEST_APP pointing at resources/app.
// Resolve the tests' application imports against the package on the drive.
import {registerHooks} from 'node:module'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {after} from 'node:test'

const app=process.env.FIELD_TEST_SOURCE==='1'?null:resolve(process.env.FIELD_TEST_APP)
const root=mkdtempSync(join(tmpdir(),'fieldbook-regression-'))
process.env.FIELD_ARCHIVES=root
after(()=>rmSync(root,{recursive:true,force:true}))

const tests=new URL('./',import.meta.url).href
if(app)registerHooks({
 resolve(specifier,context,next){
  if(context.parentURL?.startsWith(tests)&&/^\.\.\/[\w-]+\.c?js$/.test(specifier)){
   const base=specifier.endsWith('.cjs')?app:join(app,'core')
   return next(pathToFileURL(join(base,specifier.slice(3))).href,context)
  }
  return next(specifier,context)
 }
})
for(const name of ['activity','updates','favorites','gutenberg','vault','navigation',
                   'guidance','arrival','relevance','zones','road-labels','national-view']){
 await import('./'+name+'.test.js')
}
