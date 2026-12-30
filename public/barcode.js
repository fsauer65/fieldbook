// ZXing JS 0.21.3 (Apache-2.0), loaded only when scanning.
export async function decodeBarcode({width,height,data}){
 await import('./vendor/zxing.js')
 const z=globalThis.ZXing
 const gray=new Uint8ClampedArray(width*height)
 for(let i=0;i<gray.length;i++)gray[i]=(data[i*4]+2*data[i*4+1]+data[i*4+2])>>2
 const f=z.BarcodeFormat
 const hints=new Map([[z.DecodeHintType.POSSIBLE_FORMATS,[f.EAN_13,f.EAN_8,f.UPC_A]]])
 const reader=new z.MultiFormatReader()
 for(const rotated of [false,true]){
  let pixels=gray
  if(rotated){
   pixels=new Uint8ClampedArray(gray.length)
   for(let i=0;i<height;i++)for(let j=0;j<width;j++)pixels[j*height+i]=gray[i*width+j]
  }
  const source=new z.RGBLuminanceSource(pixels,rotated?height:width,rotated?width:height)
  try{return reader.decode(new z.BinaryBitmap(new z.HybridBinarizer(source)),hints).getText()}
  catch(e){if(!(e instanceof z.NotFoundException))throw e}
 }
 return ''
}
