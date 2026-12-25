/**
 * Runs after `next build`. Tells browsers to run only the scripts that this build put into each page, so that nothing slipped
 * into a page by somebody else can run. The pages are plain files, so the rule goes into the page itself instead of a header.
 */
import { createHash } from 'node:crypto';
import { globSync, readFileSync, writeFileSync } from 'node:fs';

for (const file of globSync('dist/**/*.html')) {
  const html = readFileSync(file, 'utf8');
  const inline = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(([, code]) => code);
  const hashes = new Set(inline.map((code) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`));
  const rules = {
    'default-src': ["'self'"],
    // WebAssembly unpacks the 3D models.
    'script-src': ["'self'", "'wasm-unsafe-eval'", ...hashes],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    // The contact form and the visit counter, see src/data/site.ts.
    'connect-src': ["'self'", 'data:', 'blob:', 'https://api.web3forms.com', 'https://*.goatcounter.com'],
    'worker-src': ["'self'", 'blob:'],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'", 'mailto:'],
  };
  const policy = Object.entries(rules)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
  const marked = html.replace(/<meta charSet="utf-8"\/>/, (tag) => `${tag}<meta http-equiv="Content-Security-Policy" content="${policy}"/>`);
  if (marked === html) throw new Error(`${file}: no place for the security policy`);
  writeFileSync(file, marked);
}
