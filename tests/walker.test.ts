import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { Walker, stops } from '../src/walker'

const frame = 1 / 60
const walkingSpeed = 4.5

// All routes use world-aligned WASD. Only the starting point is placed.
function start(x: number, y: number, z: number) {
  const w = new Walker()
  w.place(new Vector3(x, y + 1.7, z), new Vector3(x, y + 1.7, z - 1))
  return w
}

function near(actual: number, expected: number, message: string, tolerance = 1e-5) {
  assert.ok(Math.abs(actual - expected) < tolerance,
    `${message} — expected ${expected}, got ${actual}`)
}

function hold(w: Walker, seconds: number, key?: string, secured = false) {
  if (key) w.keys.add(key)
  for (let left = seconds; left > 1e-10; left -= frame) {
    const dt = Math.min(frame, left)
    w.mechanical(dt)
    w.advance(dt, secured)
  }
  w.clear()
}

function walk(w: Walker, axis: 'x' | 'z', destination: number) {
  const delta = destination - w.feet[axis]
  const key = axis === 'x' ? (delta > 0 ? 'KeyD' : 'KeyA') : (delta > 0 ? 'KeyS' : 'KeyW')
  hold(w, Math.abs(delta) / walkingSpeed, key)
  near(w.feet[axis], destination, `Could not walk to ${axis}=${destination} from ${destination - delta} at height ${w.feet.y}`)
  assert.equal(w.grounded, true)
}

function awaitLift(w: Walker, level: number, passenger: boolean) {
  assert.equal(w.target, stops[level])
  assert.equal(w.riding, passenger)
  const startY = w.feet.y
  let arrived = false
  let peakSpeed = 0
  for (let i = 0; i < 20 / frame; i++) {
    const before = w.elevator
    arrived = w.mechanical(frame)
    const speed = Math.abs(w.elevator - before) / frame
    assert.ok(speed <= 8 + 1e-7, 'Lift exceeded its speed limit')
    peakSpeed = Math.max(peakSpeed, speed)
    near(w.feet.y, passenger ? w.elevator : startY, 'Lift and player height')
    if (arrived) break
    if (passenger) {
      assert.equal(w.inLift, true)
      const previous = w.feet.clone()
      w.keys.add('KeyA')
      w.keys.add('Space')
      w.advance(frame, false)
      w.clear()
      assert.ok(previous.equals(w.feet), 'Movement must be locked during travel')
      if (i === 2) {
        w.ride((level + 1) % 4)
        w.call()
        assert.equal(w.target, stops[level], 'A running lift must keep its destination')
      }
    }
  }
  assert.equal(arrived, true, 'Lift did not arrive in 20 seconds')
  assert.ok(peakSpeed > 5, 'Lift did not accelerate')
  assert.equal(w.elevator, stops[level])
  assert.equal(w.riding, false)
  assert.equal(w.liftSpeed, 0)
  assert.equal(w.mechanical(frame), false, 'Arrival should only fire once')
  if (passenger) {
    near(w.feet.x, -3.5, 'Cabin center X')
    near(w.feet.z, -15, 'Cabin center Z')
  }
}

test('35 alternating flights reach L3 and can be walked back down via both intermediate stops', () => {
  const w = start(-3.5, 0, -22)
  const landings = new Map([[5, 20], [33, 124], [35, 132]])
  for (let n = 1; n <= 35; n++) {
    const lane = n % 2 ? -22 : -20.2
    walk(w, 'z', lane)
    walk(w, 'x', 0)
    near(w.feet.y, (n - 0.5) * 132 / 35, `Midpoint of flight ${n}`)
    walk(w, 'x', n % 2 ? 3.5 : -3.5)
    near(w.feet.y, n * 132 / 35, `Landing after flight ${n}`)
    const stop = landings.get(n)
    if (stop !== undefined) {
      walk(w, 'z', -16.95)
      near(w.feet.y, stop, `Connector to deck at ${stop} m`)
      walk(w, 'z', lane)
      near(w.feet.y, n * 132 / 35, `Return to flight ${n}`)
    }
  }
  assert.equal(w.walkingSurface, 'grating')
  for (let n = 35; n >= 1; n--) {
    walk(w, 'z', n % 2 ? -22 : -20.2)
    walk(w, 'x', n % 2 ? -3.5 : 3.5)
    near(w.feet.y, (n - 1) * 132 / 35, `Descent from flight ${n}`)
  }
  assert.equal(w.walkingSurface, 'concrete')
})

test('L3 maintenance gallery connects to the call station and the shaft blocks entry until arrival', () => {
  const w = start(15.15, 132, 9.95)
  walk(w, 'x', 17.3)
  walk(w, 'z', -14.25)
  walk(w, 'x', -1.25)
  assert.equal(w.nearLift, true)
  assert.equal(w.inLift, false)
  hold(w, 0.5, 'KeyA')
  assert.ok(w.feet.x > -2.16, 'Empty shaft must remain closed')
  w.ride(1)
  assert.equal(w.target, 0)
  w.call()
  awaitLift(w, 3, false)
  walk(w, 'x', -3.5)
  assert.equal(w.inLift, true)
  for (const level of [1, 2, 3, 0]) {
    w.ride(level)
    awaitLift(w, level, true)
    assert.equal(w.inLift, true)
    assert.equal(w.walkingSurface, 'grating')
  }
  walk(w, 'x', 0)
  near(w.feet.y, 0, 'Ground level after disembarking')
  assert.equal(w.inLift, false)
})

for (const from of [0, 3]) {
  test(`L${from} to L2, through the airlock, up and down three decks and back to the lift`, () => {
    const w = start(-1.26, stops[from], -14.63)
    if (from !== 0) {
      w.call()
      awaitLift(w, from, false)
    }
    walk(w, 'x', -3.6)
    assert.equal(w.inLift, true)
    w.ride(2)
    awaitLift(w, 2, true)
    walk(w, 'x', 0)
    walk(w, 'z', -6)
    assert.equal(w.nearHatch, true)
    assert.equal(w.inside, false)
    hold(w, 0.7, 'KeyS')
    assert.ok(w.feet.z <= -4.86 && w.feet.z > -4.92, 'Closed hatch must block entry')
    w.hatchTarget = 1
    hold(w, 0.25)
    assert.ok(w.hatch > 0 && w.hatch < 0.8)
    hold(w, 0.1, 'KeyS')
    assert.ok(w.feet.z <= -4.86, 'Partly open hatch must still block the capsule')
    hold(w, 0.6)
    assert.equal(w.hatch, 1)
    walk(w, 'z', -2.9)
    near(w.feet.y, 123.25, 'Airlock access ramp')
    assert.equal(w.inside, true)
    assert.equal(w.walkingSurface, 'hull')
    walk(w, 'z', 0)
    near(w.feet.y, 122.5, 'Equipment deck')
    assert.equal(w.nearLadder, true)
    for (const [key, seconds, height] of [
      ['Space', 1.45, 126.7], ['Space', 2, 130.9],
      ['KeyQ', 1.65, 126.7], ['ControlLeft', 2, 122.5],
    ] as const) {
      hold(w, seconds, key)
      assert.equal(w.ladder, true)
      hold(w, 0.3)
      near(w.feet.y, height, 'Settled ladder height', 0.02)
      assert.equal(w.ladder, false)
      walk(w, 'x', 1.9)
      near(w.feet.y, height, 'Walking on the selected deck')
      walk(w, 'x', 0)
    }
    walk(w, 'z', -5.8)
    assert.equal(w.inside, false)
    near(w.feet.y, 124, 'Bridge after leaving the ship')
    w.hatchTarget = 0
    hold(w, 1)
    assert.equal(w.hatch, 0)
    walk(w, 'z', -15)
    walk(w, 'x', -3.5)
    assert.equal(w.inLift, true)
  })
}

test('a retracted bridge cannot be crossed from L2', () => {
  const w = start(0, 124, -14)
  hold(w, 1, 'KeyS', true)
  assert.ok(w.feet.z <= -12.62 && w.feet.z > -12.68)
  near(w.feet.y, 124, 'L2 edge')
})

test('bunker rear door blocks exit and re-entry until opened', () => {
  const w = start(0, 6, 258.5)
  assert.equal(w.inBunker, true)
  hold(w, 2, 'KeyS')
  assert.ok(w.feet.z <= 264.51 && w.feet.z > 264.45)
  assert.equal(w.nearDoor, true)
  w.doorTarget = 1
  hold(w, 0.4)
  assert.ok(w.door > 0 && w.door < 0.81)
  hold(w, 0.1, 'KeyS')
  assert.ok(w.feet.z <= 264.51)
  hold(w, 0.5)
  walk(w, 'z', 267)
  assert.equal(w.inBunker, false)
  assert.equal(w.walkingSurface, 'sand')
  w.doorTarget = 0
  hold(w, 1)
  assert.equal(w.door, 0)
  hold(w, 0.7, 'KeyW')
  assert.ok(w.feet.z >= 265.29 && w.feet.z < 265.35)
  w.doorTarget = 1
  hold(w, 1)
  walk(w, 'z', 258.5)
  assert.equal(w.inBunker, true)
  assert.equal(w.walkingSurface, 'concrete')
  near(w.feet.y, 6, 'Bunker floor')
})

test('the bunker and tower are connected by a continuous ground route around the flame trench', () => {
  const w = start(0, 6, 258.5)
  w.doorTarget = 1
  hold(w, 1)
  walk(w, 'z', 267)
  walk(w, 'x', 44)
  assert.equal(w.walkingSurface, 'sand')
  w.keys.add('ShiftLeft')
  hold(w, 278.1 / 8.5, 'KeyW')
  near(w.feet.z, -11.1, 'Sprint past the eastern trench outlet')
  near(w.feet.y, 0, 'Concrete apron')
  walk(w, 'x', 0)
  walk(w, 'z', -15)
  assert.equal(w.nearLift, true)
  walk(w, 'x', -3.5)
  assert.equal(w.inLift, true)
})

test('the L1 catwalk reaches the pad deck but stops at the engine aperture', () => {
  const w = start(0, 20, -14)
  walk(w,'z',-8)
  hold(w,1,'KeyS')
  assert.ok(w.feet.z < -5 && w.feet.z > -5.2)
  walk(w,'z',-14)
})

test('the former service vehicle parking area is walkable',()=>{
  const w=start(22,0,-39)
  walk(w,'z',-19)
  walk(w,'x',54)
})
