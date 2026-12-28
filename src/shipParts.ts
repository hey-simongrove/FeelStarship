import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, Float32BufferAttribute, Group,
  InstancedMesh, LatheGeometry, Material, Matrix3, Matrix4, Mesh, Quaternion, SphereGeometry,
  TorusGeometry, Vector2, Vector3,
} from 'three'

export const PI = Math.PI
export const TAU = PI * 2
export type XYZ = [number, number, number]
export const polar = (a: number, r: number, y: number): XYZ => [Math.sin(a) * r, y, Math.cos(a) * r]
export const yaw = (a: number, x = 0, y = 0, z = 0) => new Matrix4().makeRotationY(a).setPosition(x, y, z)
export function pose([x, y, z]: XYZ, rot: XYZ = [0, 0, 0]) {
  return new Matrix4().makeRotationFromEuler(new Euler(...rot, 'YXZ')).setPosition(x, y, z)
}
export const lathe = (profile: [number, number][], n = 64, start = 0, angle = TAU) =>
  new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), n, start, angle)

const cube = new BoxGeometry()
const unitTubes = new Map<number,CylinderGeometry>()
const sphere = new SphereGeometry(1, 12, 8)
const up = new Vector3(0, 1, 0)

// Bake small unique assemblies into a single indexed buffer. Repeated assemblies
// (complete engines, fins, trusses) can then share the same buffer by instancing.
export class Parts {
  private frame = new Matrix4()
  private p: number[] = []
  private n: number[] = []
  private c: number[] = []
  private uv: number[] = []
  private index: number[] = []

  get count() { return this.p.length / 3 }
  get indexCount() { return this.index.length }

  at(frame: Matrix4, build: () => void) {
    const old = this.frame
    this.frame = old.clone().multiply(frame)
    build()
    this.frame = old
  }

  add(g: BufferGeometry, color = 0xffffff, m = new Matrix4()) {
    const model = this.frame.clone().multiply(m)
    const normal = new Matrix3().getNormalMatrix(model)
    const start = this.count
    const v = new Vector3(), tint = new Color(color)
    const { position, normal: normals, uv, color: rgb } = g.attributes
    for (let k = 0; k < position.count; k++) {
      v.fromBufferAttribute(position, k).applyMatrix4(model)
      this.p.push(v.x, v.y, v.z)
      v.fromBufferAttribute(normals, k).applyNormalMatrix(normal)
      this.n.push(v.x, v.y, v.z)
      if (rgb) this.c.push(tint.r * rgb.getX(k), tint.g * rgb.getY(k), tint.b * rgb.getZ(k))
      else this.c.push(tint.r, tint.g, tint.b)
      this.uv.push(uv?.getX(k) ?? 0, uv?.getY(k) ?? 0)
    }
    const idx = g.index
    const end = idx ? idx.count : position.count
    for (let k = 0; k < end; k++) this.index.push(start + (idx ? idx.getX(k) : k))
  }

  box(c: number, pos: XYZ, size: XYZ, rot: XYZ = [0, 0, 0]) {
    this.add(cube, c, pose(pos, rot).scale(new Vector3(...size)))
  }

  ball(c: number, pos: XYZ, radii: XYZ) {
    this.add(sphere, c, pose(pos).scale(new Vector3(...radii)))
  }

  rod(c: number, a: XYZ, b: XYZ, r: number, sides = 8) {
    const p = new Vector3(...a), q = new Vector3(...b)
    const center = p.clone().lerp(q, .5)
    const rotation = new Quaternion().setFromUnitVectors(up, q.clone().sub(p).normalize())
    const m = new Matrix4().compose(center, rotation, new Vector3(r, q.distanceTo(p), r))
    let tube=unitTubes.get(sides)
    if(!tube){
      tube=new CylinderGeometry(1,1,1,sides)
      unitTubes.set(sides,tube)
    }
    this.add(tube,c,m)
  }

  ring(c: number, y: number, r: number, gauge: number, segments = 64) {
    this.add(new TorusGeometry(r, gauge, 6, segments), c, pose([0, y, 0], [-PI / 2, 0, 0]))
  }

  geometry() {
    const geom = new BufferGeometry()
    geom.setAttribute('position', new Float32BufferAttribute(this.p, 3))
    geom.setAttribute('normal', new Float32BufferAttribute(this.n, 3))
    geom.setAttribute('color', new Float32BufferAttribute(this.c, 3))
    geom.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    geom.setIndex(this.index)
    return geom
  }
}

export function mount<T extends Mesh>(group: Group, part: T, name: string) {
  part.name = name
  part.castShadow = part.receiveShadow = true
  group.add(part)
  return part
}

export function instances(root: Group, g: BufferGeometry, material: Material, frames: Matrix4[], name: string) {
  const part = new InstancedMesh(g, material, frames.length)
  frames.forEach((matrix, i) => part.setMatrixAt(i, matrix))
  return mount(root, part, name)
}

// Tangent ogive with a spherical 0.65 m crown. The two arcs have a common
// tangent and meet at y=51.764 m, so there is no crease in the reflections.
const crown = .65, radius = 4.5, length = 15.6
const arc = (radius ** 2 + (length - crown) ** 2 - crown ** 2) / (2 * (radius - crown))
const transition = 36.5 + (length - crown) * arc / (arc - crown)
export function hullRadius(y: number) {
  if (y <= 36.5) return radius
  if (y > transition) return Math.sqrt(Math.max(0, crown ** 2 - (y - 51.45) ** 2))
  return radius - arc + Math.sqrt(arc ** 2 - (y - 36.5) ** 2)
}

// Match the viewport edges to meridians of the tank and ogive. Each pane
// band and its two flanking steel panels share the same boundary vertices.
const columns=128
export const sill = 39.03, lintel = 41.62, windowArc = 20*TAU/columns
export const doorY = 32.83, doorR = 1.18

export function ogive(y1: number, y2: number, offset = 0, n = 32, start = 0, angle = TAU) {
  const profile: [number, number][] = []
  const segments=Math.max(2,Math.round(angle*columns/TAU))
  for (let i = 0; i <= n; i++) {
    // Denser stations on the spherical crown resolve the nearly flat tip.
    const t=y1>=transition?1-(1-i/n)**2:i/n
    const y = y1 + (y2 - y1) * t
    profile.push([Math.max(.0001, hullRadius(y) - offset), y])
  }
  const geometry=lathe(profile,segments,start,angle)
  // Analytic arc normals make reflections continuous across the independently
  // tessellated window, crown and barrel sections.
  const normals=geometry.attributes.normal
  for(let row=0;row<=n;row++){
    const y=profile[row][1]
    const ny=y>transition?(y-51.45)/crown:(y-36.5)/arc
    const radial=Math.sqrt(Math.max(0,1-ny*ny))
    for(let i=0;i<=segments;i++){
      const a=start+angle*i/segments
      normals.setXYZ(i*(n+1)+row,radial*Math.sin(a),ny,radial*Math.cos(a))
    }
  }
  return geometry
}

// Keep real holes in both skins. Each row of the hatch patch spans the long
// arc outside the circular airlock, with the two ends sharing its curved rim.
export function shipSkin(offset = 0) {
  const r = 4.5 - offset
  const parts = new Parts()
  parts.add(lathe([[r, offset ? 29 : 0], [r, doorY - doorR]], columns))
  const rows = 28
  const patch = new CylinderGeometry(r, r, 2 * doorR, columns, rows, true)
  const { position, normal } = patch.attributes
  for (let j = 0; j <= rows; j++) {
    const a = (j / rows) * PI
    const half = Math.asin(doorR * Math.sin(a) / r)
    for (let i = 0; i <= columns; i++) {
      const theta = PI + half + (TAU - 2 * half) * i / columns
      const index = j * (columns + 1) + i
      position.setXYZ(index, ...polar(theta, r, doorY + doorR * Math.cos(a)))
      normal.setXYZ(index, Math.sin(theta), 0, Math.cos(theta))
    }
  }
  parts.add(patch)
  parts.add(lathe([[r, doorY + doorR], [r, 36.5]], columns))
  parts.add(ogive(36.5, sill, offset, 12))
  for (const a of [0, PI]) parts.add(ogive(sill, lintel, offset, 12, a + windowArc, PI - 2 * windowArc))
  parts.add(ogive(lintel, offset ? 46.55 : transition, offset, 42))
  if (!offset) parts.add(ogive(transition, 52.1, 0, 12))
  return parts.geometry()
}
