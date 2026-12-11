#!/usr/bin/env node
/* eslint-disable @typescript-eslint/explicit-function-return-type -- plain Node ESM script */
/**
 * Verify that every electron-builder `.blockmap` is paired with its artifact
 * and is structurally valid. Used by the release workflow before upload.
 *
 * electron-builder writes external blockmaps for Windows NSIS installers and
 * macOS ZIP archives (the Linux AppImage keeps its blockmap embedded, so it
 * has no separate file). An external blockmap is gzip-compressed JSON:
 *
 *   { version: "2", files: [{ name, offset, checksums, sizes }] }
 *
 * The sum of `sizes` must equal the artifact size. Each checksum is a base64
 * Blake2b-144 digest. If this file is malformed, electron-updater would fall
 * back to a full download, so fail the build instead of silently shipping it.
 */
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

const blockmapPaths = process.argv.slice(2)

if (blockmapPaths.length === 0) {
  console.error('Usage: node scripts/verify-blockmaps.mjs <artifact.blockmap> [...]')
  process.exit(2)
}

let failed = false

for (const blockmapPath of blockmapPaths) {
  try {
    await verifyBlockmap(blockmapPath)
  } catch (error) {
    failed = true
    console.error(`✗ ${blockmapPath}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

if (failed) {
  process.exit(1)
}

async function verifyBlockmap(blockmapPath) {
  const suffix = '.blockmap'
  if (!blockmapPath.endsWith(suffix)) {
    throw new Error(`filename must end with ${suffix}`)
  }

  const artifactPath = blockmapPath.slice(0, -suffix.length)
  const artifact = await stat(artifactPath)
  if (!artifact.isFile() || artifact.size === 0) {
    throw new Error(`artifact is missing or empty: ${artifactPath}`)
  }

  const compressed = await readFile(blockmapPath)
  let blockmap
  try {
    blockmap = JSON.parse(gunzipSync(compressed).toString('utf8'))
  } catch {
    throw new Error('not a gzip-compressed JSON blockmap')
  }

  if (blockmap.version !== '2') {
    throw new Error(`unsupported blockmap version: ${String(blockmap.version)}`)
  }

  if (!Array.isArray(blockmap.files) || blockmap.files.length !== 1) {
    throw new Error('blockmap must contain exactly one file entry')
  }

  const [file] = blockmap.files
  const { checksums, sizes, offset } = file ?? {}

  if (offset !== 0) {
    throw new Error(`unexpected file offset: ${String(offset)}`)
  }

  if (!Array.isArray(checksums) || !Array.isArray(sizes)) {
    throw new Error('blockmap is missing checksums/sizes')
  }

  if (checksums.length === 0 || checksums.length !== sizes.length) {
    throw new Error(
      `checksum/size count mismatch: ${checksums.length} checksums, ${sizes.length} sizes`
    )
  }

  let totalSize = 0
  for (const size of sizes) {
    if (!Number.isSafeInteger(size) || size <= 0) {
      throw new Error(`invalid block size: ${String(size)}`)
    }
    totalSize += size
  }

  if (totalSize !== artifact.size) {
    throw new Error(`block sizes sum to ${totalSize}, but artifact is ${artifact.size} bytes`)
  }

  for (const checksum of checksums) {
    if (typeof checksum !== 'string' || Buffer.from(checksum, 'base64').length !== 18) {
      throw new Error(`invalid Blake2b-144 checksum: ${String(checksum)}`)
    }
  }

  const artifactName = path.basename(artifactPath)
  console.log(
    `✓ ${artifactName}: ${sizes.length} blocks, ${artifact.size} bytes, ` +
      `${compressed.length} byte blockmap`
  )
}
