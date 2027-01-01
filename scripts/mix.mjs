// Prepare a new mix: npm run mix -- <year> [art|names|tag|zip|verify] [--dir <path>]
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { parseArgs } from 'node:util'
import * as steps from './steps.mjs'

const USAGE = 'Usage: npm run mix -- <year> [art|names|tag|zip|verify] [--dir <path>]'
const STEPS = ['art', 'names', 'tag', 'zip', 'verify']

// Reads answers line by line, so that piped input works too.
let lines
let reader
async function ask(question) {
  if (!reader) {
    reader = readline.createInterface({ input: process.stdin })
    lines = reader[Symbol.asyncIterator]()
  }
  process.stdout.write(question)
  const { value, done } = await lines.next()
  if (done) throw new Error('No more input. Stopped.')
  return value
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { dir: { type: 'string' } },
  })
  const [yearText, step, ...rest] = positionals
  if (!/^\d{4}$/.test(yearText ?? '') || rest.length || (step && !STEPS.includes(step))) {
    throw new Error(USAGE)
  }
  const year = Number(yearText)
  const mix = { year, dir: path.resolve(values.dir ?? path.join(os.homedir(), 'Downloads', yearText)) }

  if (step) {
    await steps[step](mix, ask)
    return
  }

  console.log('Checking inputs')
  const data = steps.checkInputs(mix)
  console.log(`  ${data.tracks.length} tracks, both covers`)
  console.log('Cover art')
  await steps.art(mix)
  console.log('Tracks')
  await steps.tag(mix, ask)
  console.log('Zip')
  steps.zip(mix)
  console.log(`
Now upload to the S3 bucket mix.suraiyahossain.com:
  ${path.join(mix.dir, 'output', 'tracks')}  ->  ${year}/tracks/
  ${path.join(mix.dir, 'output', `${data.mixTitle}.zip`)}  ->  ${year}/`)
  await ask(`
Press Enter when done. (Or press Ctrl-C and later run: npm run mix -- ${year} verify) `)
  console.log('Verify')
  await steps.verify(mix)
  console.log('\nNext: npm run build && npm run preview, then npm run deploy.')
}

main()
  .catch((error) => {
    console.error(`\n${error.message}`)
    process.exitCode = 1
  })
  .finally(() => reader?.close())
