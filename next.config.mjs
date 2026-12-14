/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ["exceljs", "pdf-lib"],
  },
};

export default nextConfig;
