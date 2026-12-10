import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["cjs"],
  outExtensions: () => ({
    js: ".cjs",
  }),
  external: [
    /^@prisma\//,
    /^@hunto\//,
    "bcryptjs",
    "busboy",
    "mammoth",
    "nodemailer",
    "unpdf",
    "express",
    "cors",
    "morgan",
    "body-parser",
  ],
});
