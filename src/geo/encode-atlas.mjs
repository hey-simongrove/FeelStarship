// Optional offline conversion of the four geographic datasets in README.md.
// This script and its tools are independent of the game and production build.
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import sharp from 'sharp'

const width=2560,height=width/2
const samples=4
const coverage=new Int8Array(width*height)

// Natural Earth's geographic shapefiles contain closed polygon rings. Sort
// edge crossings at each sample row and fill alternate intervals. Adjacent
// features change parity twice at their shared edge, leaving no seam.
function rasterize(path,value){
  const shp=readFileSync(path)
  const rows=Array.from({length:height*samples},()=>[])
  for(let head=100;head<shp.length;head+=8+2*shp.readInt32BE(head+4)){
    const record=head+8
    if(shp.readInt32LE(record)!==5)throw new Error('Expected a Polygon shapefile')
    const count=shp.readInt32LE(record+36),points=shp.readInt32LE(record+40)
    const start=record+44+4*count
    const offsets=Array.from({length:count},(_,i)=>shp.readInt32LE(record+44+4*i))
    offsets.push(points)
    for(let ring=0;ring<count;ring++){
      let px,py
      for(let j=offsets[ring];j<offsets[ring+1];j++){
        const p=start+16*j
        const x=(180+shp.readDoubleLE(p))*width*samples/360
        const y=(90-shp.readDoubleLE(p+8))*height*samples/180
        if(j!==offsets[ring]){
          for(let row=Math.ceil(Math.min(y,py)-.5);row<Math.max(y,py)-.5;row++){
            rows[row].push(px+(x-px)*(row+.5-py)/(y-py))
          }
        }
        px=x;py=y
      }
    }
  }
  for(const [y,xs] of rows.entries()){
    xs.sort((a,b)=>a-b)
    if(xs.length%2)throw new Error('Open boundary at row '+y)
    const base=Math.floor(y/samples)*width
    for(let j=0;j<xs.length;j+=2){
      for(let x=Math.ceil(xs[j]-.5);x<xs[j+1]-.5;x++){
        coverage[base+Math.floor(x/samples)]+=value
      }
    }
  }
}

rasterize('land.shp',1)
rasterize('lakes.shp',-1)
const color=await sharp('day.jpg').resize(width,height).removeAlpha().raw().toBuffer()
const rgba=Buffer.alloc(width*height*4)
for(let i=0;i<coverage.length;i++){
  rgba[4*i]=color[3*i]
  rgba[4*i+1]=color[3*i+1]
  rgba[4*i+2]=color[3*i+2]
  // Keep thin islands and coastal strips with at least 25% land coverage.
  rgba[4*i+3]=coverage[i]>=samples*samples/4?255:0
}
const surface=await sharp(rgba,{raw:{width,height,channels:4}})
  .webp({quality:23,alphaQuality:100,effort:5}).toBuffer()

// Suppress JPEG ringing in the dark background, then preserve dimmer city
// clusters with a power curve. Lossless encoding keeps the zero level exact.
const gray=await sharp('night.jpg').resize(2048,1024).greyscale().raw().toBuffer()
const levels=gray.map(x=>Math.round((Math.max(0,x-20)/235)**.59*7)*255/7)
const lights=await sharp(levels,{raw:{width:2048,height:1024,channels:1}})
  .webp({lossless:true,effort:5}).toBuffer()

const bytes=gzipSync([surface,lights].map(b=>'data:image/webp;base64,'+b.toString('base64')).join('\n')).length
if(bytes>104000)throw new Error('Atlas over budget at '+bytes+' bytes')
console.log(bytes,'bytes of gzipped inline data')
writeFileSync('surface.webp',surface)
writeFileSync('lights.webp',lights)
