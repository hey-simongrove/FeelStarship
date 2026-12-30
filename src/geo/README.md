# Orbital Earth atlas

The standalone build embeds both north-up, equirectangular WebP maps. They are historical composites. Local weather, sun position, ocean reflections and atmospheric scattering come from the renderer.

* `surface.webp` uses [NASA Earth Observatory, Blue Marble: Next Generation with topography](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/), July 2004, by Reto Stöckli. RGB contains display colors with relief shading. Alpha is an independently rasterized land mask derived from [Natural Earth land](https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-land/) and [lakes](https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-lakes/), both at 1:50 million scale and [in the public domain](https://www.naturalearthdata.com/about/terms-of-use/). At 2560 × 1280 each pixel covers about 15.7 km at the equator. Fine inlets, small islands and individual buildings cannot be resolved.
* `lights.webp` uses [NASA Earth Observatory, Black Marble](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/), 2016 grayscale, by Joshua Stevens with Suomi NPP VIIRS data from Miguel Román, NASA GSFC. The 2048 × 1024 map stores relative brightness in eight levels, with the background suppressed to reduce compression artifacts. It does not measure current light output.

## Rebuilding the maps

The game build requires no extra tools. To reproduce the maps, copy `encode-atlas.mjs` into a temporary directory and put these four inputs alongside it.

| Local input | Source |
| --- | --- |
| `day.jpg` | [July 2004, 5400 × 2700](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography/july/world.topo.200407.3x5400x2700.jpg) |
| `night.jpg` | [2016 grayscale, 3600 × 1800](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144897/BlackMarble_2016_01deg_gray.jpg) |
| `land.shp` | Extract `ne_50m_land.shp` from [Natural Earth land](https://naturalearth.s3.amazonaws.com/50m_physical/ne_50m_land.zip) and rename it. |
| `lakes.shp` | Extract `ne_50m_lakes.shp` from [Natural Earth lakes](https://naturalearth.s3.amazonaws.com/50m_physical/ne_50m_lakes.zip) and rename it. |

Run the following in that directory with Node 26.

```sh
npm install --no-save sharp@0.35.6
node encode-atlas.mjs
```

Copy the resulting `surface.webp` and `lights.webp` here. The converter checks the gzipped size of both inline assets before writing them.
