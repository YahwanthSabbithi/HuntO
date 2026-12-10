import path from "node:path";
import { fileURLToPath } from "node:url";
import { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."),
  },
};

export default nextConfig;
