import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

/** Changes whenever a file in the folder does, so browsers can keep these files for good. */
const edition = (folder) => {
  const hash = createHash('sha256');
  for (const file of readdirSync(folder).sort()) hash.update(file).update(readFileSync(`${folder}/${file}`));
  return hash.digest('hex').slice(0, 8);
};

// The thesis page waits for Arman's yes. Until then only the test address shows it: `THESIS=shown npm run build`.
const thesis = process.env.THESIS === 'shown';

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  distDir: 'dist',
  trailingSlash: true,
  images: { unoptimized: true },
  pageExtensions: ['ts', 'tsx', ...(thesis ? ['thesis.tsx'] : [])],
  env: {
    FILM_EDITION: edition('public/film'),
    SHARE_EDITION: edition('public/share'),
    THESIS: thesis ? 'shown' : '',
  },
};

export default nextConfig;
