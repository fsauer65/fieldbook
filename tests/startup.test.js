import {test} from 'node:test'
import assert from 'node:assert/strict'
import {configuration,eligible,watcher} from '../startup.js'
const uuid='12345678-1234-1234-1234-123456789ABC'
const drive={Internal:false,BusProtocol:'USB',VolumeUUID:uuid,MountPoint:'/Volumes/Test'}
test('only the external USB volume containing the app qualifies',()=>{
 assert.ok(eligible(drive,drive.MountPoint))
 for(const change of [{Internal:true},{BusProtocol:'PCI'},{VolumeUUID:''},{MountPoint:'/Volumes/Other'}]){
  assert.ok(!eligible({...drive,...change},drive.MountPoint))
 }
})
test('login helper pins the volume and signed app, with no volume name dependency',()=>{
 const config=configuration(uuid,'a'.repeat(40))
 assert.ok(config.includes(uuid)&&config.includes('a'.repeat(40)))
 assert.ok(!config.includes('/Volumes/'))
 assert.ok(config.includes('<key>StartOnMount</key><true/>')&&watcher.includes('field VolumeUUID'))
})
