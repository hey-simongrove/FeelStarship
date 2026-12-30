import { RepeatWrapping, TextureLoader } from 'three'

// NASA Earth Observatory, Blue Marble (July 2004) and Black Marble (2016).
// Vite inlines both local files in the standalone build. Keep north at the top
// of the source images for the ground track. TextureLoader's default Y flip
// maps +90° to v=1 and –90° to v=0 in the globe shader.
export function createEarthAtlas(){
  const loader=new TextureLoader()
  const surface=loader.load(new URL('./geo/surface.webp',import.meta.url).href)
  const lights=loader.load(new URL('./geo/lights.webp',import.meta.url).href)
  // Keep raw channels. The shader interprets surface.rgb as sRGB on land,
  // surface.a as land coverage, and lights.r as relative night brightness.
  for(const map of [surface,lights]){
    map.wrapS=RepeatWrapping
    map.anisotropy=4
  }
  return {surface,lights}
}
