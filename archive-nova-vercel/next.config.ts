import type { NextConfig } from 'next'
import { qaAdPreviewEnabled, validateQaPreviewConfig } from './lib/qa-preview-config'

validateQaPreviewConfig(process.env)

const contentSecurityPolicy = [
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  'upgrade-insecure-requests',
].join('; ')

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
]

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_NOVA_AD_PREVIEW_ENABLED: String(qaAdPreviewEnabled(process.env)) },
  poweredByHeader: false,
  // All runtime art already uses bounded, pre-encoded local or authorized
  // media routes. No next/image consumers: close the generic optimizer to
  // prevent unneeded resizing/transcoding/cache work on arbitrary requests.
  images: { unoptimized: true },
  // The PDF parser loads a relative worker file at runtime. Preserve its native package.
  serverExternalPackages: ['pdf-parse', '@napi-rs/canvas'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
      {
        // Auth callback URLs may contain single-use verification tokens.
        source: '/auth/:path*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
      {
        source: '/api/post-media/:path*',
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      },
    ]
  },
}

export default nextConfig
