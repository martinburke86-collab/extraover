/** @type {import('next').NextConfig} */
const nextConfig = {
  // The app uses plain <img> tags, never next/image, so the built-in
  // optimizer stays off and /_next/image returns 404.
  images: { unoptimized: true },
  serverExternalPackages: ['@libsql/client', '@react-pdf/renderer', 'exceljs'],
}
module.exports = nextConfig
