import {build} from 'esbuild'
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
const dest=process.argv[2]||'../../public/vendor'
const {metafile}=await build({entryPoints:['index.js'],bundle:true,minify:true,metafile:true,format:'esm',outfile:dest+'/prosemirror.js'})
const packages=new Set(Object.keys(metafile.inputs).filter(x=>x.startsWith('node_modules/')).map(x=>x.split('/')[1]))
const notices=[]
for(const name of Array.from(packages).sort()){
 const dir='node_modules/'+name+'/'
 const license=readdirSync(dir).find(x=>/^licen[cs]e([.-].*)?$/i.test(x))
 if(!license)throw Error('Missing license for '+name)
 notices.push(name+'\n'+readFileSync(dir+license,'utf8').trim().replace(/[ \t]+$/gm,''))
}
writeFileSync(dest+'/prosemirror-LICENSE.txt',notices.join('\n\n')+'\n')
writeFileSync(dest+'/prosemirror.css',readFileSync('node_modules/prosemirror-view/style/prosemirror.css','utf8').trim()+'\n')
