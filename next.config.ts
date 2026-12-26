import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["postgres", "pg", "@modelcontextprotocol/server"],
};
export default config;
