import { PrismaClient } from "@prisma/client";
import { getConfig } from "./config";

let client: PrismaClient | null = null;
let connectedUrl = "";

export function getDb(): PrismaClient {
  if (!process.env.DATABASE_URL) process.env.DATABASE_URL = getConfig().databaseUrl;
  const url = process.env.DATABASE_URL;
  if (!client || connectedUrl !== url) {
    if (client) void client.$disconnect();
    connectedUrl = url;
    client = new PrismaClient();
  }
  return client;
}

export async function disconnectDb(): Promise<void> {
  if (!client) return;
  await client.$disconnect();
  client = null;
  connectedUrl = "";
}
