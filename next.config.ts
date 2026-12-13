import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  turbopack: { root: process.cwd() },
  outputFileTracingRoot: process.cwd(),
  async redirects() {
    return [{ source: '/lemmata', destination: '/vezquill', permanent: true }];
  },
  outputFileTracingExcludes: { '/*': ['./projects/**/*', './docs/**/*', './scripts/**/*', './.git/**/*', './.tools/**/*', './tmp/**/*', './temp/**/*', './.venv-research/**/*', './vezquill-settings.json', './.vezquill-install.json', './lemmata-settings.json', './.lemmata-install.json', './.env', './.env.*'] },
  reactStrictMode: false,
  typescript: {
    ignoreBuildErrors: false,
  },
};

export default nextConfig;
