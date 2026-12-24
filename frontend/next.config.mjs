/** @type {import('next').NextConfig} */
const nextConfig = {
  // Dockerfile copies .next/standalone, so the build must emit it.
  output: "standalone",
};

export default nextConfig;
