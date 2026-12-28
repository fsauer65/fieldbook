import test from 'node:test'
import assert from 'node:assert/strict'
import {routeRequests} from '../public/atlas.js'

test('disable repeat planning and run only the newest edited route after a slow request',async()=>{
 let rev=1,disabled=false
 const first=Promise.withResolvers(),sent=[]
 const routes=routeRequests(async body=>{
  sent.push(body)
  return body==='A'?first.promise:body
 },()=>rev,()=>{disabled=routes.busy()})
 const a=routes.request(rev,'A')
 assert.equal(disabled,true)
 rev++
 assert.equal(routes.busy(),false)
 const b=routes.request(rev,'B')
 const c=routes.request(++rev,'C')
 assert.deepEqual(sent,['A'])
 first.reject(Error('No connected route'))
 await assert.rejects(a,/No connected route/)
 assert.equal(await b,undefined)
 assert.equal(await c,'C')
 assert.deepEqual(sent,['A','C'])
 assert.equal(disabled,false)
})

test('clearing a route cancels a waiting calculation',async()=>{
 let rev=1
 const first=Promise.withResolvers(),sent=[]
 const routes=routeRequests(body=>{sent.push(body);return first.promise},()=>rev,()=>{})
 const a=routes.request(rev,'A')
 const b=routes.request(++rev,'B')
 rev++
 first.resolve('old')
 await Promise.all([a,b])
 assert.deepEqual(sent,['A'])
 assert.equal(routes.busy(),false)
})
