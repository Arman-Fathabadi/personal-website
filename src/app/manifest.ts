import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

/** For visitors who put the site on their home screen. It opens as a normal page. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Arman Fathabadi',
    short_name: 'Arman',
    start_url: '/',
    display: 'browser',
    background_color: '#2a0719',
    theme_color: '#2a0719',
    icons: [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' })),
  };
}
