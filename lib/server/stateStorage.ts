import fs from "fs";
import { promises as fsPromises } from "fs";
import path from "path";

import { Redis } from "@upstash/redis";

export type StorageBackend = "upstash-redis" | "local-file";

const DATA_DIR = path.join(process.cwd(), ".data");
const STORE_PATH = path.join(DATA_DIR, "kagi-vault-state.json");
const REDIS_KEY = "kagi-vault:state";

function hasRedisConfig() {
  return Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

function getRedisClient() {
  return hasRedisConfig() ? Redis.fromEnv() : null;
}

export function getStorageBackend(): StorageBackend {
  return hasRedisConfig() ? "upstash-redis" : "local-file";
}

async function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    await fsPromises.mkdir(DATA_DIR, { recursive: true });
  }
}

export async function readStoredState<T>() {
  const redis = getRedisClient();

  if (redis) {
    try {
      const raw = await redis.get<string>(REDIS_KEY);

      if (typeof raw !== "string" || !raw.trim()) {
        return null;
      }

      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  try {
    if (!fs.existsSync(STORE_PATH)) {
      return null;
    }

    const raw = await fsPromises.readFile(STORE_PATH, "utf8");
    if (!raw.trim()) {
      return null;
    }

    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function writeStoredState(value: unknown) {
  const raw = JSON.stringify(value, null, 2);
  const redis = getRedisClient();

  if (redis) {
    await redis.set(REDIS_KEY, raw);
    return;
  }

  await ensureDataDir();
  await fsPromises.writeFile(STORE_PATH, raw, "utf8");
}
