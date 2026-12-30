#!/usr/bin/env node

// SPDX-License-Identifier: Apache-2.0

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { packageWakeWordModel } from './package-wakeword-model.mjs'

const componentUrl =
  'https://components-file.espressif.com/components/espressif/esp-sr/2.4.7/espressif__esp-sr-v2.4.7.zip'
const componentHash = '809d0041cdddd98a278f0d5afef7bb60a451290577b98cf718dfffc91bdcbd9b'
const firmwareDirectory = fileURLToPath(new URL('..', import.meta.url))
const outputDirectory = path.join(firmwareDirectory, 'dist', 'wakeword-model')
const modelFile = path.join(outputDirectory, 'stackchan-wakenet-v247.bin')
const noticeFile = path.join(outputDirectory, 'esp-sr-2.4.7-LICENSE.txt')
const modelSha256 = '3f4c14a5f1cda06cba9d1983dfa37a8cd0de768a9d0082d2b07aa2a2a45f705b'

function sha256(data) {
  return createHash('sha256').update(data).digest('hex')
}

async function alreadyPackaged() {
  try {
    const model = await readFile(modelFile)
    const notice = await readFile(noticeFile)
    return sha256(model) === modelSha256 && notice.length > 0
  } catch {
    return false
  }
}

async function findComponent(directory, depth = 0) {
  if (!directory || depth > 4) return undefined
  try {
    const manifest = path.join(directory, 'idf_component.yml')
    await stat(manifest)
    if ((await readFile(manifest, 'utf8')).includes('2.4.7')) return directory
  } catch {
    // Keep walking candidate directories.
  }
  let entries = []
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return undefined
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (!/esp-sr|espressif__esp-sr|managed_components|ComponentManager/.test(entry.name) && depth > 0) continue
    const found = await findComponent(path.join(directory, entry.name), depth + 1)
    if (found) return found
  }
  return undefined
}

async function downloadComponent() {
  const work = await mkdtemp(path.join(tmpdir(), 'stackchan-esp-sr-'))
  const archive = path.join(work, 'esp-sr.zip')
  const response = await fetch(componentUrl)
  if (!response.ok || !response.body) throw new Error(`ESP-SR download failed: ${response.status}`)
  await pipeline(response.body, createWriteStream(archive))
  const extracted = spawnSync('unzip', ['-q', archive, '-d', work], { stdio: 'inherit' })
  if (extracted.status !== 0) throw new Error('ESP-SR archive could not be extracted')
  const component = (await findComponent(work)) ?? work
  return { component, work }
}

export async function prepareWakeWordModel() {
  if (await alreadyPackaged()) {
    console.log(`[stack-chan] wake-word model ready: ${modelFile}`)
    return modelFile
  }

  const candidates = [
    process.env.STACKCHAN_ESP_SR_COMPONENT,
    path.join(
      firmwareDirectory,
      'dist/tmp/esp32/m5stack_cores3/release/stack-chan-host/xsProj-esp32s3/managed_components/espressif__esp-sr',
    ),
    path.join(process.env.HOME ?? '', '.cache/Espressif/ComponentManager'),
  ]
  let component
  for (const candidate of candidates) {
    component = await findComponent(candidate)
    if (component) break
  }

  let temporary
  try {
    if (!component) {
      const downloaded = await downloadComponent()
      component = downloaded.component
      temporary = downloaded.work
    }
    const packed = await packageWakeWordModel(component)
    await mkdir(outputDirectory, { recursive: true })
    const { writeFile } = await import('node:fs/promises')
    await writeFile(modelFile, packed.model)
    await writeFile(noticeFile, packed.notice)
    console.log(`[stack-chan] packaged Hi, Stack Chan model from ${component} (${componentHash.slice(0, 8)})`)
    return modelFile
  } finally {
    if (temporary) await rm(temporary, { recursive: true, force: true })
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  prepareWakeWordModel().catch((error) => {
    console.error(`[stack-chan] ${error.message}`)
    process.exitCode = 1
  })
}
