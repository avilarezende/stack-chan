import assert from 'node:assert/strict'
import test from 'node:test'
import { detectFace, gazeFromFace } from './detect.js'

function frameFromRgb(width, height, paint) {
  const buffer = new Uint8Array(width * height * 2)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const { r, g, b } = paint(x, y)
      const value = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
      const index = (y * width + x) * 2
      buffer[index] = value & 255
      buffer[index + 1] = value >> 8
    }
  }
  return { width, height, imageType: 'rgb565le', buffer }
}

test('detectFace finds a skin-colored blob and ignores a dark frame', () => {
  const empty = frameFromRgb(40, 30, () => ({ r: 10, g: 10, b: 10 }))
  assert.equal(detectFace(empty), undefined)

  const face = frameFromRgb(40, 30, (x, y) =>
    x >= 20 && x <= 34 && y >= 8 && y <= 22 ? { r: 180, g: 120, b: 90 } : { r: 10, g: 10, b: 10 },
  )
  const found = detectFace(face)
  assert.ok(found)
  assert.ok(found.x > 0.5)
  const gaze = gazeFromFace(found)
  assert.equal(gaze.length, 3)
  assert.ok(gaze[1] < 0)
})
