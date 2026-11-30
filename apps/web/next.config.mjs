/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone', // imagen liviana para Cloud Run
  transpilePackages: ['@juguemos/shared'],
  poweredByHeader: false,
};
export default nextConfig;
