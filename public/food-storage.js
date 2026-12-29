// Durations are [unit, earliest, latest]. The source PDFs are pinned in scripts/manuals.json.
// USDA Kitchen Companion, PDF page 16. FDA Refrigerator and Freezer Storage Chart, page 1.
export const storageTypes={
 pantry:'Cool, dry pantry · intact unopened commercial cans',
 fridge:'Refrigerator · 40°F (4°C) or colder',
 freezer:'Freezer · 0°F (−18°C) or colder'
}
export const storageFoods={
 acid:{label:'High-acid cans · tomatoes or fruit',pantry:['months',12,18]},
 low:{label:'Low-acid cans · meat or vegetables',pantry:['years',2,5]},
 eggs:{label:'Fresh eggs in shell',fridge:['weeks',3,5]},
 boiled:{label:'Hard-cooked eggs',event:'Cooked',fridge:['weeks',1]},
 ground:{label:'Raw ground meat or poultry',fridge:['days',1,2],freezer:['months',3,4]},
 whole:{label:'Raw whole chicken or turkey',fridge:['days',1,2],freezer:['years',1]},
 pieces:{label:'Raw chicken or turkey pieces',fridge:['days',1,2],freezer:['months',9]},
 steak:{label:'Raw steaks',fridge:['days',3,5],freezer:['months',6,12]},
 chops:{label:'Raw chops',fridge:['days',3,5],freezer:['months',4,6]},
 roast:{label:'Raw roasts',fridge:['days',3,5],freezer:['months',4,12]},
 bacon:{label:'Bacon',fridge:['days',7],freezer:['months',1]},
 sausage:{label:'Raw sausage',fridge:['days',1,2],freezer:['months',1,2]},
 lunch:{label:'Lunch meat · unopened',fridge:['weeks',2],freezer:['months',1,2]},
 openLunch:{label:'Lunch meat · opened',event:'Opened',fridge:['days',3,5],freezer:['months',1,2]},
 soup:{label:'Cooked soup or stew',event:'Cooked',fridge:['days',3,4],freezer:['months',2,3]},
 meat:{label:'Cooked meat dishes',event:'Cooked',fridge:['days',3,4],freezer:['months',2,3]},
 poultry:{label:'Cooked poultry dishes',event:'Cooked',fridge:['days',3,4],freezer:['months',4,6]}
}

// Offer a candidate only. The user must confirm the food, storage and start date.
export function storageMatch(name){
 if(/\b(?:home[ -]?canned|infant|formula|baby|refrigerate|pickled|dried|jerky|powder|mix|smoked)\b/i.test(name))return ''
 if(/\b(?:can|canned|cans)\b/i.test(name)){
  if(/\b(?:tomatoes|tomato (?:paste|sauce)|peaches|pears|pineapple|fruit cocktail)\b/i.test(name))return 'acid'
  if(/\b(?:green beans|peas|corn|carrots|potatoes|tuna|salmon|mackerel|chicken|beef)\b/i.test(name))return 'low'
  return ''
 }
 if(/\b(?:cooked|prepared|soup|sauce|flavo[u]?re?d?|seasoning|broth|salad)\b/i.test(name))return ''
 if(/\bground (?:beef|pork|turkey|chicken|lamb|veal)\b/i.test(name))return 'ground'
 if(/\bwhole (?:chicken|turkey)\b/i.test(name))return 'whole'
 if(/\b(?:chicken|turkey) (?:wings?|breasts?|thighs?|drumsticks?)\b/i.test(name))return 'pieces'
 if(/\bhard[ -]boiled eggs?\b/i.test(name))return 'boiled'
 if(/^(?:fresh |large |grade a )*eggs?$/i.test(name.trim()))return 'eggs'
 if(/^bacon$/i.test(name.trim()))return 'bacon'
 return ''
}

export function storageGuide(food,storage){
 const row=storageFoods[food],range=row?.[storage]
 if(!Array.isArray(range))return null
 const [unit,min,max]=range
 const event=storage==='freezer'?'Frozen':storage==='pantry'?'Packed':row.event||'Purchased'
 const duration=(max?min+'–'+max:min)+' '+(min===1&&!max?unit.slice(0,-1):unit)
 const source=storage==='pantry'?'USDA Kitchen Companion':'FDA Refrigerator and Freezer Storage Chart'
 return {unit,min,duration,event,source}
}

export function reviewDate(food,storage,start){
 const rule=storageGuide(food,storage)
 if(!rule||!/^\d{4}-\d\d-\d\d$/.test(start))return ''
 const d=new Date(start+'T00:00:00Z')
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==start)return ''
 const {unit,min}=rule
 if(unit==='days'||unit==='weeks')d.setUTCDate(d.getUTCDate()+min*(unit==='weeks'?7:1))
 else{
  // Clamp month ends, e.g. Jan 31 + one month becomes the last day in February.
  const day=d.getUTCDate()
  d.setUTCMonth(d.getUTCMonth()+min*(unit==='years'?12:1)+1,0)
  d.setUTCDate(Math.min(day,d.getUTCDate()))
 }
 return d.getUTCFullYear()>9999?'':d.toISOString().slice(0,10)
}
