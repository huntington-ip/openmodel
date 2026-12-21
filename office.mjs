import https from 'node:https'
import { Readable } from 'node:stream'

// Public root certificate of the Huntington office CA (valid to 2036-10-26). SHA-256 fingerprint:
// 36ED67BBACC01D0C6D929D3741C4411DD1D54FE9A48AAA54408E9C0CC11C24D4
// It is used only for the hosts matched below, so it cannot vouch for any other site.
export const officeCA = `-----BEGIN CERTIFICATE-----
MIIBozCCAUigAwIBAgIRAM1n0AQc+YV5gZ8COigY3hYwCgYIKoZIzj0EAwIwLzEt
MCsGA1UEAxMkSHVudGluZ3RvbiBPZmZpY2UgQ0EgLSAyMDI2IEVDQyBSb290MB4X
DTI2MTIxODE0MTY0NloXDTM2MTAyNjE0MTY0NlowLzEtMCsGA1UEAxMkSHVudGlu
Z3RvbiBPZmZpY2UgQ0EgLSAyMDI2IEVDQyBSb290MFkwEwYHKoZIzj0CAQYIKoZI
zj0DAQcDQgAEDxOsCbORyIisExeRBAcGNfTytmBfhoMM39krrchD5NQR5IjsvbSD
QQniLVR6PHIk3KCvg5IC4OG2od5OfDgjdKNFMEMwDgYDVR0PAQH/BAQDAgEGMBIG
A1UdEwEB/wQIMAYBAf8CAQEwHQYDVR0OBBYEFKvDycrz0sBFkd5BVAnfzCIDep2w
MAoGCCqGSM49BAMCA0kAMEYCIQCYVf1NpAhqVGGqUuW4IAHULxZIVQMImX+pvq4C
/3P4XgIhAI1nAnuu62wJ1lDcuTBAWDS+CA9YReArgAx827sVTt2u
-----END CERTIFICATE-----
`
export function isOffice(url) {
  const { protocol, hostname } = new URL(url)
  return protocol === 'https:' && /(^|\.)huntingtonip\.internal$/i.test(hostname)
}
// fetch() has no portable per-request CA option, so office hosts go through node:https.
export function officeFetch(url, { method = 'GET', headers = {}, body, signal } = {}, ca = officeCA) {
  return new Promise((ok, fail) => {
    const req = https.request(
      url,
      {
        method,
        signal,
        ca,
        rejectUnauthorized: true,
        headers: body ? { ...headers, 'content-length': Buffer.byteLength(body) } : headers,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400) {
          res.destroy()
          return fail(Error('unexpected redirect'))
        }
        const empty = [204, 205].includes(res.statusCode)
        if (empty) res.resume()
        ok(
          new Response(empty ? null : Readable.toWeb(res), {
            status: res.statusCode,
            headers: { 'content-type': res.headers['content-type'] || 'application/json' },
          }),
        )
      },
    )
    req.once('error', fail)
    req.end(body)
  })
}
