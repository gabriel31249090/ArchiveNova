// Verify the locked and installed Writer ecosystem stays on one release.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const manifest = read(resolve(root, 'package.json'))
const lock = read(resolve(root, 'package-lock.json'))
const version = manifest.dependencies['@tiptap/core']
let checks = 0
const eq = (actual, expected, label) => { assert.equal(actual, expected, label); checks++ }
for (const name of ['@tiptap/react', '@tiptap/pm']) eq(manifest.dependencies[name], version, name)
for (const name of ['@tiptap/extension-bubble-menu', '@tiptap/extension-floating-menu']) {
  eq(manifest.overrides[name], version, `override ${name}`)
  const matches = Object.entries(lock.packages).filter(([key]) => key.endsWith(`/node_modules/${name}`) || key === `node_modules/${name}`)
  eq(matches.length, 1, `single locked copy of ${name}`)
}
for (const [path, pkg] of Object.entries(lock.packages)) {
  if (!path.includes('/@tiptap/')) continue
  eq(pkg.version, version, `lock ${path}`)
  const installedPath = resolve(root, path, 'package.json')
  assert(installedPath.startsWith(root + sep), 'installed package path must stay in the checkout')
  eq(read(installedPath).version, version, `installed ${path}`)
  for (const name of ['@tiptap/core', '@tiptap/pm']) {
    if (pkg.peerDependencies?.[name]) eq(pkg.peerDependencies[name], version, `peer ${path}: ${name}`)
  }
}
console.log(`PASS ${checks} Writer dependency alignment checks (${version})`)
