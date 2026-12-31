/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false,
  experimental: {
    staleTimes: { dynamic: 0 },
  },
};
export default nextConfig;
