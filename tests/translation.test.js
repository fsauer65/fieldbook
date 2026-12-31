import {test} from 'node:test'
import assert from 'node:assert/strict'
import {detected} from '../public/tools.js'
import {languages} from '../public/languages.js'
import {translationPrompt,terminology} from '../translate.js'
import speech from '../speech.cjs'

test('Ask detects German and leaves ambiguous short queries alone',()=>{
 assert.equal(detected('Wie binde ich einen Palstek?',true),'de')
 assert.equal(detected('How do I tie a bowline knot?',true),'en')
 assert.equal(detected('GPS',true),'')
 assert.equal(detected('¿Dónde está la estación?'),'es')
})
test('both engines have bounded plain text prompts and validated languages',()=>{
 assert.equal(Object.keys(languages).length,51)
 for(const engine of [true,false]){
  const p=translationPrompt('de','en','Wie? <end_of_turn>example',engine)
  assert.match(p,/German.*English/)
  assert.ok(!p.includes('<end_of_turn>example'))
  for(const a of ['constructor','__proto__','en',''])assert.throws(()=>translationPrompt(a,'en','Text',engine))
  assert.throws(()=>translationPrompt('de','en','x'.repeat(1201),engine))
 }
})
test('nautical terms use the source and translation direction',()=>{
 assert.equal(terminology('de','en','Wie binde ich einen Palstek?','How do I tie a Palstek knot?'),'How do I tie a bowline knot?')
 assert.equal(terminology('en','de','bowline knot','Bowline-Schlinge'),'Palstek')
 assert.equal(terminology('de','en','Wie heißt du?','Palstek'),'Palstek')
})
test('voice list maps locales to local language codes and ignores malformed entries',()=>{
 const voices=speech.macVoices('Eddy (German)   de_DE # Hallo\nAnna  de_DE  # Hallo\nNora nb_NO # Hei\nOther')
 assert.deepEqual([...voices],[['de','Anna'],['no','Nora']])
})
test('Dutch prefers the Netherlands regardless of voice order, with a Belgian fallback',()=>{
 const be='Ellen  nl_BE # Hallo',nl='Xander  nl_NL # Hallo'
 for(const lines of [[be,nl],[nl,be]])assert.equal(speech.macVoices(lines.join('\n')).get('nl'),'Xander')
 assert.equal(speech.macVoices(be).get('nl'),'Ellen')
 assert.equal(speech.selectVoices([['nl-BE','nl-BE'],['nl-NL','nl-NL']]).get('nl'),'nl-NL')
 assert.equal(speech.selectVoices([['nl','nl']]).get('nl'),'nl')
})

test('navigation prefers a standard US English voice without changing the translator',()=>{
 const entries='Albert en_US # Hello\nSamantha en_US # Hello\nXander nl_NL # Hallo'
 assert.equal(speech.macVoices(entries,true).get('en'),'Samantha')
 assert.equal(speech.macVoices(entries,true).get('nl'),'Xander')
 assert.equal(speech.macVoices(entries).get('en'),'Albert')
})

test('macOS navigation removes novelty voices and lists Premium before Enhanced and standard',()=>{
 const entries=['Bad News en_US','Samantha en_US','Bells en_US','Fiona (Enhanced) en_GB_U_SD@sd=gbsct',
  'Isha (Premium) en_IN','Ava (Premium) en_US','Zarvox en_US','Wobble en_US']
 const options=new Map()
 const voices=speech.macVoices(entries.map(line=>line+' # Hello').join('\n'),true,options)
 assert.equal(voices.get('en'),'Ava (Premium)')
 assert.deepEqual([...options.get('en').keys()],['Ava (Premium)','Isha (Premium)','Fiona (Enhanced)','Samantha'])
 assert.equal(options.get('en').get('Fiona (Enhanced)').locale,'en-GB')
 assert.equal(speech.macVoices('Albert en_US # Hello',true).has('en'),false)
})

test('navigation favors Enhanced over standard and breaks quality ties by region',()=>{
 const entries='Samantha en_US # Hello\nDaniel (Enhanced) en_GB # Hello\nEllen (Enhanced) nl_BE # Hallo\nXander (Enhanced) nl_NL # Hallo'
 const voices=speech.macVoices(entries,true)
 assert.equal(voices.get('en'),'Daniel (Enhanced)')
 assert.equal(voices.get('nl'),'Xander (Enhanced)')
 assert.equal(speech.macVoices(entries).get('en'),'Samantha')
})
