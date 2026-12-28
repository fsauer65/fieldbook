import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseNote,writeNote,imageSource,attachmentName} from '../public/markdown.js'

test('visual editor preserves Markdown structure, page links and soft line breaks',()=>{
 const input='# Checklist [[Trip]]\n\n- **Water**\n- *Compass*\n\n> First\n> Second\n\n`code` and [[A_B]]'
 const doc=parseNote(input)
 const kinds=[]
 doc.descendants(node=>kinds.push(node.type.name))
 for(const kind of ['heading','bullet_list','blockquote','hard_break','page'])assert.ok(kinds.includes(kind))
 assert.ok(doc.eq(parseNote(writeNote(doc))))
 assert.match(writeNote(doc),/\[\[A_B\]\]/)
})
test('typing a page reference in the visual editor keeps the link in source',()=>{
 const schema=parseNote('').type.schema
 const p=schema.nodes.paragraph.create(null,schema.text('Read [[My page]] now'))
 assert.equal(writeNote(schema.nodes.doc.create(null,p)),'Read [[My page]] now')
})
test('image references survive Markdown and only resolve attached pictures',()=>{
 const name='Trail (1) & 山 #2 %.jpg'
 const md='![Peak]('+imageSource(name)+')'
 const doc=parseNote(md)
 const node=doc.firstChild.firstChild
 assert.equal(node.type.name,'image')
 assert.equal(attachmentName(node.attrs.src,[name]),name)
 assert.equal(writeNote(doc),md)
 assert.equal(attachmentName(node.attrs.src,[]),undefined)
 for(const src of ['attachment:%xx','attachment:notes.pdf','https://example.org/a.jpg','file:///image.jpg','data:image/gif;base64,AAA']){
  assert.equal(attachmentName(src,['notes.pdf','a.jpg','image.jpg']),undefined)
 }
})
test('raw HTML stays inert and code is not treated as embedded content',()=>{
 const raw='<img src="https://example.org/x" onerror="alert(1)">'
 assert.equal(parseNote(raw).textContent,raw)
 const doc=parseNote('```\n[[Page]] ![Pic](attachment:p.jpg)\n```')
 assert.equal(doc.firstChild.type.name,'code_block')
 assert.equal(doc.firstChild.childCount,1)
 assert.equal(doc.firstChild.firstChild.type.name,'text')
})

import {renameImages} from '../public/markdown.js'
test('rename changes only actual image destinations, preserving examples and other names',()=>{
 const text='![a](attachment:old.jpg)\n\n`![a](attachment:old.jpg)`\n\n![other](attachment:old.jpg.png)'
 assert.equal(renameImages(text,'old.jpg','new.jpg'),text.replace('attachment:old.jpg','attachment:new.jpg'))
 assert.equal(renameImages('![alt][pic]\n\n[pic]: attachment:old.jpg','old.jpg','new.jpg'),'![alt][pic]\n\n[pic]: attachment:new.jpg')
})

import {imageFormat} from '../public/notebook.js'
test('image transfer recognizes clipboard MIME and dropped filenames and rejects unsupported data',()=>{
 assert.equal(imageFormat({type:'image/png',size:200}),'png')
 assert.equal(imageFormat({type:'',name:'photo.JPEG',size:100}),'jpg')
 assert.equal(imageFormat({type:'image/webp',name:'x.webp',size:500}),'webp')
 assert.throws(()=>imageFormat({type:'image/svg+xml',name:'file.svg',size:50}))
 assert.throws(()=>imageFormat({type:'image/gif',size:32*1024**2+1}))
})
