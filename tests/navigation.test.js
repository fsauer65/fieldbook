import {test} from 'node:test'
import assert from 'node:assert/strict'
import {navigation,parseNavigation} from '../navigation.js'

test('directions accept a typo, saved names, travel modes and intermediate stops',()=>{
 assert.deepEqual(parseNavigation('hod do I get from home to mayo clinic?'),{kind:'route',from:'home',to:'mayo clinic',via:[],mode:'auto'})
 assert.deepEqual(parseNavigation('Drive from Phoenix to Denver via Albuquerque.'),{kind:'route',from:'Phoenix',to:'Denver',via:['Albuquerque'],mode:'auto'})
 assert.equal(parseNavigation('Take me home.').from,'')
 assert.equal(parseNavigation('Walking directions from work to the nearest pharmacy').mode,'pedestrian')
 assert.equal(parseNavigation('How far is the nearest hospital?').to,'the nearest hospital')
 assert.equal(parseNavigation('Find a gas station near me.').kind,'nearby')
 assert.equal(parseNavigation('Bike from home to work').mode,'bicycle')
})
test('general questions stay in the library without inference',async()=>{
 for(const q of ['How does GPS work?','How do I plan a route?','What is a bowline knot?','What is Mayo Clinic?'])
  assert.equal(await navigation(q,()=>assert.fail()),null)
})
test('model hints require review and cannot introduce places',async()=>{
 const q='I am heading to Denver from home and want to stop at work first'
 const hint={kind:'route',from:'home',to:'Denver',via:['work']}
 assert.equal((await navigation(q,()=>hint)).review,true)
 assert.equal(await navigation(q,()=>({...hint,to:'Boston'})),null)
 assert.equal(await navigation(q,()=>({...hint,via:['Boston']})),null)
 assert.equal(await navigation(q,()=>null),null)
})
