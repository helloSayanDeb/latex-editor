import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader:false,
  output: 'standalone',
  turbopack: { root: process.cwd() },
  outputFileTracingRoot: process.cwd(),
  outputFileTracingExcludes: { '/*': ['./projects/**/*', './docs/**/*', './tests/**/*', './tools/**/*', './scripts/**/*', './.git/**/*', './.tools/**/*', './tmp/**/*', './temp/**/*', './.venv-research/**/*', './vezquill-settings.json', './.vezquill-install.json', './.env', './.env.*'] },
  reactStrictMode: false,
  typescript: {
    ignoreBuildErrors: false,
  },
};

export default nextConfig;
