const CAPTURE = Object.freeze({ width: 160, height: 120, imageType: 'rgb565le' })

function rgb565le(buffer, index) {
  const value = buffer[index] | (buffer[index + 1] << 8)
  return {
    r: ((value >> 11) & 31) * 8,
    g: ((value >> 5) & 63) * 4,
    b: (value & 31) * 8,
  }
}

function rgb565be(buffer, index) {
  const value = (buffer[index] << 8) | buffer[index + 1]
  return {
    r: ((value >> 11) & 31) * 8,
    g: ((value >> 5) & 63) * 4,
    b: (value & 31) * 8,
  }
}

function isSkin(r, g, b) {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  return r > 95 && g > 40 && b > 20 && max - min > 15 && Math.abs(r - g) > 15 && r > g && r > b
}

/**
 * Find a skin-colored blob in a CoreS3 RGB565 frame.
 * Returns normalized centroid in image space, or undefined when no face-like region is present.
 */
export function detectFace(frame) {
  if (!frame?.buffer || !frame.width || !frame.height) return
  const bytes = frame.buffer instanceof Uint8Array ? frame.buffer : new Uint8Array(frame.buffer)
  const decode = frame.imageType === 'rgb565be' ? rgb565be : rgb565le
  const step = 2
  let count = 0
  let sumX = 0
  let sumY = 0
  for (let y = 0; y < frame.height; y += step) {
    for (let x = 0; x < frame.width; x += step) {
      const { r, g, b } = decode(bytes, (y * frame.width + x) * 2)
      if (!isSkin(r, g, b)) continue
      count += 1
      sumX += x
      sumY += y
    }
  }
  const samples = Math.ceil(frame.width / step) * Math.ceil(frame.height / step)
  if (count < Math.max(12, samples * 0.02)) return
  return {
    x: sumX / count / frame.width,
    y: sumY / count / frame.height,
    coverage: count / samples,
  }
}

/** Map an image-space face centroid onto the host lookAt coordinates. */
export function gazeFromFace(face) {
  const yaw = (0.5 - face.x) * 0.8
  const pitch = (0.5 - face.y) * 0.35
  return [0.7, yaw, pitch]
}

export { CAPTURE }
