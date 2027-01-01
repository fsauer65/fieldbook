import {languages} from './public/languages.js'
// Router locale plus live cues that don't come from the route engine.
function cues(name,locale,prefix,now,waiting,lost,checking,offroute,unavailable,arrived,stop,end,remote,test){
 return {name,locale,prefix,now,waiting,lost,checking,offroute,unavailable,arrived,stop,end,remote,test}
}
export const directions={
 en:cues('English','en-US','In','Now','Waiting for GPS. Guidance will start automatically.','GPS signal lost. Guidance paused.','Checking position…','Off route. Recalculating.','No new route found. Check the map.','You have arrived at your destination.','You will reach your next stop.','You will reach the end of the planned route.','End of mapped route. The selected land pin is farther away.','Turn right onto Main Street.'),
 de:cues('Deutsch','de-DE','In','Jetzt','Warte auf GPS.','GPS-Signal verloren. Zielführung pausiert.','Position wird geprüft…','Route verlassen. Route wird neu berechnet.','Keine neue Route gefunden. Karte prüfen.','Ende der geplanten Route erreicht.','Sie erreichen den nächsten Zwischenstopp.','Sie erreichen das Ende der geplanten Route.','Ende der kartierten Route. Der markierte Punkt liegt weiter entfernt.','Rechts auf die Main Street abbiegen.'),
 es:cues('Español','es-ES','En','Ahora','Esperando señal GPS.','Se perdió la señal GPS. Guía en pausa.','Comprobando la posición…','Fuera de la ruta. Recalculando.','No se encontró una nueva ruta. Revise el mapa.','Ha llegado al final de la ruta prevista.','Llegará a la siguiente parada.','Llegará al final de la ruta prevista.','Fin de la ruta cartografiada. El punto marcado está más lejos.','Gire a la derecha en Main Street.'),
 fr:cues('Français','fr-FR','Dans','Maintenant','En attente du GPS.','Signal GPS perdu. Guidage en pause.','Vérification de la position…','Hors itinéraire. Nouveau calcul en cours.','Aucun nouvel itinéraire trouvé. Vérifiez la carte.','Vous avez atteint la fin du trajet prévu.','Vous arriverez à la prochaine étape.','Vous arriverez à la fin du trajet prévu.','Fin du trajet cartographié. Le point choisi est plus loin.','Tournez à droite sur Main Street.'),
 it:cues('Italiano','it-IT','Tra','Ora','In attesa del GPS.','Segnale GPS perso. Guida in pausa.','Verifica della posizione…','Fuori percorso. Ricalcolo in corso.','Nessun nuovo percorso trovato. Controlla la mappa.','Hai raggiunto la fine del percorso previsto.','Raggiungerai la prossima tappa.','Raggiungerai la fine del percorso previsto.','Fine del percorso sulla mappa. Il punto scelto è più lontano.','Gira a destra su Main Street.'),
 nl:cues('Nederlands','nl-NL','Over','Nu','Wachten op gps.','Gps-signaal verloren. Navigatie gepauzeerd.','Positie controleren…','Buiten de route. De route wordt opnieuw berekend.','Geen nieuwe route gevonden. Controleer de kaart.','Je hebt het einde van de geplande route bereikt.','Je bereikt de volgende tussenstop.','Je bereikt het einde van de geplande route.','Einde van de route op de kaart. Het gekozen punt ligt verderop.','Sla rechtsaf naar Main Street.'),
 pt:cues('Português','pt-BR','Em','Agora','Aguardando sinal GPS.','Sinal GPS perdido. Navegação pausada.','Verificando posição…','Fora da rota. Recalculando.','Nenhuma nova rota encontrada. Verifique o mapa.','Você chegou ao fim da rota planejada.','Você chegará à próxima parada.','Você chegará ao fim da rota planejada.','Fim da rota mapeada. O ponto marcado fica mais longe.','Vire à direita na Main Street.')
}
export function directionLanguage(code){
 if(typeof code!=='string'||!Object.hasOwn(languages,code))throw Error('Unsupported directions language.')
 return directions[code]??directions.en
}

// Valhalla marks the highway on the leg entering or leaving the split.
// A ramp type by itself can also describe a local turn lane.
export function highwayRampPrompt(language,turn,before){
 if(!before||!(before.highway||turn.highway)||![17,18,19,20,21].includes(turn.type))return
 const side=turn.type===17?0:[18,20].includes(turn.type)?1:2
 const prompts={
  en:['Take the ramp now.','Take the ramp on the right now.','Take the ramp on the left now.'],
  nl:['Neem nu de afrit.','Neem nu de afrit rechts.','Neem nu de afrit links.'],
  de:['Jetzt die Rampe nehmen.','Jetzt die Rampe rechts nehmen.','Jetzt die Rampe links nehmen.'],
  es:['Toma la rampa ahora.','Toma la rampa a la derecha ahora.','Toma la rampa a la izquierda ahora.'],
  fr:['Prenez la bretelle maintenant.','Prenez la bretelle à droite maintenant.','Prenez la bretelle à gauche maintenant.'],
  it:['Prendi ora la rampa.','Prendi ora la rampa a destra.','Prendi ora la rampa a sinistra.'],
  pt:['Pegue a rampa agora.','Pegue a rampa à direita agora.','Pegue a rampa à esquerda agora.']
 }
 const cue=(prompts[language]||prompts.en)[side]
 return language==='nl'&&!before.highway?cue.replace('afrit','oprit'):cue
}

// Walking side is a preference for the next turn, not a claim of pavement
// or an instruction to cross a street.
const sidewalks={
 en:['Use the left sidewalk if available.','Use the right sidewalk if available.'],
 de:['Wenn möglich, den linken Gehweg benutzen.','Wenn möglich, den rechten Gehweg benutzen.'],
 es:['Si es posible, usa la acera izquierda.','Si es posible, usa la acera derecha.'],
 fr:['Si possible, empruntez le trottoir de gauche.','Si possible, empruntez le trottoir de droite.'],
 it:['Se possibile, usa il marciapiede a sinistra.','Se possibile, usa il marciapiede a destra.'],
 nl:['Neem indien mogelijk de stoep aan de linkerkant.','Neem indien mogelijk de stoep aan de rechterkant.'],
 pt:['Se possível, use a calçada à esquerda.','Se possível, use a calçada à direita.']
}
export function sidewalkPrompt(language,side){
 return (sidewalks[language]||sidewalks.en)[side==='left'?0:1]
}

// Only describe a contiguous group that can be identified unambiguously.
const lanePhrases={
 en:['Use the left lane.','Use the middle lane.','Use the right lane.','Stay in the left # lanes.','Stay in the middle # lanes.','Stay in the right # lanes.'],
 nl:['Neem de linkerrijstrook.','Neem de middelste rijstrook.','Neem de rechterrijstrook.','Blijf op de # linkerrijstroken.','Blijf op de middelste # rijstroken.','Blijf op de # rechterrijstroken.'],
 de:['Links einordnen.','Mittig einordnen.','Rechts einordnen.','Die # linken Spuren benutzen.','Die # mittleren Spuren benutzen.','Die # rechten Spuren benutzen.'],
 fr:['Prenez la voie de gauche.','Prenez la voie centrale.','Prenez la voie de droite.','Restez sur les # voies de gauche.','Restez sur les # voies centrales.','Restez sur les # voies de droite.'],
 es:['Use el carril izquierdo.','Use el carril central.','Use el carril derecho.','Use los # carriles de la izquierda.','Use los # carriles centrales.','Use los # carriles de la derecha.'],
 it:['Usa la corsia di sinistra.','Usa la corsia centrale.','Usa la corsia di destra.','Usa le # corsie di sinistra.','Usa le # corsie centrali.','Usa le # corsie di destra.'],
 pt:['Use a faixa da esquerda.','Use a faixa central.','Use a faixa da direita.','Use as # faixas da esquerda.','Use as # faixas centrais.','Use as # faixas da direita.']
}
const numberedLane={
 en:'Use lane # from the left.',nl:'Neem rijstrook # van links.',de:'Spur # von links benutzen.',
 fr:'Prenez la voie numéro # en partant de la gauche.',es:'Use el carril número # desde la izquierda.',
 it:'Usa la corsia numero # da sinistra.',pt:'Use a faixa número # a partir da esquerda.'
}
function turnSide(type){
 if([9,10,11,12,18,20,23].includes(type))return 'right'
 if([13,14,15,16,19,21,24].includes(type))return 'left'
}
export function laneAdvice(lanes,language='en',turn,following){
 if(!Array.isArray(lanes)||lanes.length<2)return
 const active=lanes.map(l=>l.active===true&&l.valid===true)
 let first=active.indexOf(true),last=active.lastIndexOf(true)
 if(first<0||active.slice(first,last+1).includes(false))return
 // Prefer the router's active subset. Only break ties between lanes
 // marked for this same turn on a short, uninterrupted leg.
 const sideNow=turnSide(turn?.type),sideNext=turnSide(following?.type)
 const sameTurn=l=>l.valid_indication?.endsWith(sideNow)
 const turning=sideNow&&lanes.filter(l=>l.valid&&sameTurn(l))
 if(sideNext&&turning&&last>first&&turn.length>0&&turn.length<=.18&&turn.time<=12&&
    turning.length===last-first+1&&lanes.slice(first,last+1).every(sameTurn)){
  const selected=sideNext==='left'?first:last
  active.fill(false)
  active[selected]=true
  first=last=selected
 }
 const count=last-first+1
 if(count===lanes.length)return
 const side=first===0?0:last===lanes.length-1?2:first===lanes.length-1-last?1:null
 if(side===null&&!(count===1&&turning?.length>1))return
 const phrases=lanePhrases[language]??lanePhrases.en
 // valid_indication only describes the route. Preserve all painted arrows,
 // including shared lanes and lanes the driver should not take.
 const directions=lanes.map(l=>l.indications?.length?l.indications:l.valid_indication?[l.valid_indication]:[])
 // A painted left/right arrow alone can hide the routed U-turn. Keep the
 // other lanes as mapped and show the actual maneuver in recommended lanes.
 if(turn?.type===12||turn?.type===13){
  for(let i=first;i<=last;i++)directions[i]=[turn.type===12?'uturn right':'uturn']
 }
 const edge=Math.min(first,lanes.length-1-first)
 if(side===null&&phrases===lanePhrases.en&&edge<=3){
  const ordinal=['','second','third','fourth'][edge]
  const from=first===edge?'left':'right'
  return {active,directions,text:'Use the '+ordinal+' lane from the '+from+'.'}
 }
 const text=side===null?(numberedLane[language]??numberedLane.en).replace('#',first+1)
  :phrases[side+(count>1?3:0)].replace('#',count)
 return {active,directions,text}
}

// Keep the router's street names and localized turn instruction intact.
const lightPrompts={
 en:['At the next light, ','Go past this light, then at the next light, '],
 nl:['Bij het volgende verkeerslicht, ','Rijd dit verkeerslicht voorbij. Bij het volgende verkeerslicht, '],
 de:['An der nächsten Ampel, ','Fahren Sie an dieser Ampel vorbei. An der nächsten Ampel, '],
 es:['En el siguiente semáforo, ','Pase este semáforo. En el siguiente semáforo, '],
 fr:['Au prochain feu, ','Passez ce feu. Au feu suivant, '],
 it:['Al prossimo semaforo, ','Supera questo semaforo. Al semaforo successivo, '],
 pt:['No próximo semáforo, ','Passe por este semáforo. No próximo semáforo, ']
}
export function lightPrompt(language,instruction,pass){
 const prompts=lightPrompts[language]
 if(!prompts)return
 if(language==='en'&&/^Turn (left|right)\b/.test(instruction)){
  const lead=pass?'Go past this light, then turn $1 at the next light':'At the next light, turn $1'
  return instruction.replace(/^Turn (left|right)\b/,lead)
 }
 if(language==='nl'&&instruction.startsWith('Sla ')){
  return (pass?'Rijd dit verkeerslicht voorbij. Sla bij het volgende verkeerslicht ':'Sla bij het volgende verkeerslicht ')+instruction.slice(4)
 }
 return prompts[Number(pass)]+instruction.replace(/^./,c=>c.toLowerCase())
}

const stopPrompts={
 en:['At the next stop sign, ','At the second stop sign, '],
 nl:['Bij het volgende stopbord, ','Bij het tweede stopbord, '],
 de:['Am nächsten Stoppschild, ','Am zweiten Stoppschild, '],
 es:['En la próxima señal de stop, ','En la segunda señal de stop, '],
 fr:['Au prochain panneau stop, ','Au deuxième panneau stop, '],
 it:['Al prossimo segnale di stop, ','Al secondo segnale di stop, '],
 pt:['Na próxima placa de parada, ','Na segunda placa de parada, ']
}
export function stopPrompt(language,instruction,second){
 const prefix=stopPrompts[language]?.[Number(second)]
 if(!prefix)return
 if(language==='nl'&&instruction.startsWith('Sla ')){
  return (second?'Sla bij het tweede stopbord ':'Sla bij het volgende stopbord ')+instruction.slice(4)
 }
 return prefix+instruction.replace(/^./,c=>c.toLowerCase())
}

// Keep translated maneuver wording intact. English turns can fold the
// lane and landmark into the same sentence without touching road names.
export function approachPrompt(language,maneuver,lead,pass,hint,stop){
 const signal=stop!=null?stopPrompt(language,maneuver,stop):pass==null?null:lightPrompt(language,maneuver,pass)
 const cue=signal||lead+maneuver
 if(!hint)return cue
 if(language!=='en'||!(signal?/^Turn (left|right)\b/:/^(Turn|Keep|Take|Bear|Merge|Exit|Make)\b/).test(maneuver))return cue+' '+hint
 const use=hint.replace(/^Stay in /,'Use ').replace(/\.$/,'')
  .replace(/\b([2-5]) lanes/,(_,n)=>['','','two','three','four','five'][n]+' lanes')
 const landmark=stop==null?'next light':stop?'second stop sign':'next stop sign'
 const action=signal?maneuver.replace(/^Turn (left|right)\b/,'Turn $1 at the '+landmark):maneuver
 const before=signal?(pass?'Go past this light, then ':''):lead
 return before+(before?use.replace(/^Use/,'use'):use)+' to '+action[0].toLowerCase()+action.slice(1)
}

// A routed stop may end on the opposite side of an aisle from the
// entrance. The caller supplies only the side for the relevant approach.
export function arrivalPrompt(language,final,parking,side,name){
 const phrases={
  en:['your destination','your stop','Enter the parking lot for #','# is','on your left','on your right'],
  nl:['je bestemming','je tussenstop','Rijd het parkeerterrein van # op','# ligt','aan je linkerkant','aan je rechterkant'],
  de:['Ihr Ziel','Ihr Zwischenziel','Fahren Sie auf den Parkplatz für #','# liegt','auf der linken Seite','auf der rechten Seite'],
  fr:['votre destination','votre étape','Entrez dans le parking de #','# se trouve','sur votre gauche','sur votre droite'],
  es:['su destino','su parada','Entre al estacionamiento de #','# está','a su izquierda','a su derecha'],
  it:['la destinazione','la tappa','Entra nel parcheggio per #','# si trova','a sinistra','a destra'],
  pt:['seu destino','sua parada','Entre no estacionamento de #','# fica','à esquerda','à direita']
 }
 const words=phrases[language]||phrases.en
 const place=name||words[final?0:1]
 if(!parking&&!side)return name?name+'.':directionLanguage(language)[final?'end':'stop']
 const text=parking&&name&&words===phrases.en?'Enter the '+name+' parking lot':words[parking?2:3].replace('#',()=>place)
 return (name?text:text[0].toUpperCase()+text.slice(1))+(side?' '+words[side==='left'?4:5]:'')+'.'
}

export function stopReached(language,name,final=false){
 if(!name&&final)return directionLanguage(language).arrived
 if(!name)return ({de:'Zwischenstopp erreicht.',es:'Ha llegado a su parada.',fr:'Vous êtes à votre étape.',
  it:'Hai raggiunto la tappa.',nl:'Je hebt je tussenstop bereikt.',pt:'Você chegou à sua parada.'})[language]||'You have arrived at your stop.'
 const prefix=({de:'Sie haben Ihr Ziel erreicht: ',es:'Ha llegado a ',fr:'Vous êtes arrivé à ',
  it:'Hai raggiunto ',nl:'Je bent aangekomen bij ',pt:'Você chegou a '})[language]||'You have arrived at '
 return prefix+name+'.'
}
