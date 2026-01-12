import Redis, { type RedisOptions } from 'ioredis';

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

class MemoryCache {
  private store = new Map<string, CacheEntry<unknown>>();

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) {
      return null;
    }

    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }

    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }
}

class RedisCache {
  private client: Redis;
  private isConnected = false;

  constructor() {
    const host = process.env.REDIS_HOST || 'redis';
    const port = Number(process.env.REDIS_PORT || '6379');
    const password = process.env.REDIS_PASSWORD;

    const commonOptions: RedisOptions = {
      maxRetriesPerRequest: 3,
      retryStrategy(times) {
        return Math.min(times * 50, 2000);
      },
      reconnectOnError(err) {
        return err.message.includes('READONLY');
      },
    };

    this.client = new Redis({
      host,
      port,
      password,
      ...commonOptions,
    });

    this.client.on('connect', () => {
      console.log('✅ Redis connected');
      this.isConnected = true;
    });

    this.client.on('error', (err) => {
      console.error('❌ Redis error:', err.message);
      this.isConnected = false;
    });

    this.client.on('close', () => {
      console.log('⚠️  Redis connection closed');
      this.isConnected = false;
    });
  }

  isReady(): boolean {
    return this.isConnected;
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.isConnected) {
      return null;
    }

    try {
      const data = await this.client.get(key);
      if (!data) {
        return null;
      }
      return JSON.parse(data) as T;
    } catch (error) {
      console.error(`❌ Redis GET error for key ${key}:`, error);
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    if (!this.isConnected) {
      return;
    }

    try {
      const ttlSeconds = Math.floor(ttlMs / 1000);
      await this.client.setex(key, ttlSeconds, JSON.stringify(value));
    } catch (error) {
      console.error(`❌ Redis SET error for key ${key}:`, error);
    }
  }
}

class HybridCache {
  private memory = new MemoryCache();
  private redis = new RedisCache();

  async get<T>(key: string): Promise<T | null> {
    if (this.redis.isReady()) {
      const cached = await this.redis.get<T>(key);
      if (cached !== null) {
        return cached;
      }
    }

    return this.memory.get<T>(key);
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    this.memory.set(key, value, ttlMs);
    if (this.redis.isReady()) {
      await this.redis.set(key, value, ttlMs);
    }
  }
}

export const hybridCache = new HybridCache();
