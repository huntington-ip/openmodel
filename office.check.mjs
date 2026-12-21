// Runs under Node, Bun and Electron in CI: node office.check.mjs CERT KEY (a throwaway certificate for localhost).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import https from 'node:https'
import { officeFetch } from './office.mjs'
const [cert, key] = process.argv.slice(-2).map((f) => fs.readFileSync(f, 'utf8'))
const server = https.createServer({ cert, key }, (req, res) => {
  let body = ''
  req.on('data', (x) => (body += x))
  req.on('end', () => {
    res.writeHead(200, { 'content-type': 'text/plain' })
    res.write('a')
    setTimeout(() => res.end(body), 50)
  })
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const url = 'https://localhost:' + server.address().port + '/'
const r = await officeFetch(url, { method: 'POST', body: 'héllo' }, cert)
assert.equal(await r.text(), 'ahéllo')
await assert.rejects(officeFetch(url), 'a certificate from any other CA must be refused')
console.log('office TLS ok:', process.versions.electron ? 'electron ' + process.versions.electron : process.versions.bun ? 'bun ' + process.versions.bun : 'node ' + process.versions.node)
process.exit(0)
