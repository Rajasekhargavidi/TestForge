import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Document parsers for the visual-testing URL extractor — keep them as
  // runtime requires so bundling doesn't break their internal file access
  serverExternalPackages: ["xlsx", "pdf-parse", "mammoth", "word-extractor"],
};

export default nextConfig;
