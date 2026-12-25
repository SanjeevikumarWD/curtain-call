// Runs the room server and the Vite dev server together.
import { spawn } from 'node:child_process'
const run = (args) => spawn(process.execPath, args, { stdio: 'inherit' })
const children = [run(['--watch', 'server/index.ts']), run(['node_modules/vite/bin/vite.js'])]
const stop = () => { children.forEach((c) => c.kill()); process.exit() }
children.forEach((c) => c.on('exit', stop))
process.on('SIGINT', stop)
