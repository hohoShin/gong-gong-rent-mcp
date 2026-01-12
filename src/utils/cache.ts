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
  private client: Redis | null = null;
  private isConnected = false;
  private connectionAttempted = false;
  private lastErrorTime = 0;
  private readonly ERROR_LOG_INTERVAL = 60000; // 1분마다만 에러 로그 출력

  constructor() {
    const host = process.env.REDIS_HOST || 'redis';
    const port = Number(process.env.REDIS_PORT || '6379');
    const password = process.env.REDIS_PASSWORD;

    // Redis 비밀번호가 설정되지 않은 경우 경고
    if (!password) {
      console.warn('⚠️  REDIS_PASSWORD not set, Redis cache disabled. Using memory cache only.');
      return;
    }

    const commonOptions: RedisOptions = {
      maxRetriesPerRequest: 3,
      enableOfflineQueue: false,
      lazyConnect: true, // 초기 연결 지연
      retryStrategy(times) {
        // 최대 3번까지만 재시도
        if (times > 3) {
          return null; // 재시도 중단
        }
        return Math.min(times * 1000, 3000);
      },
      reconnectOnError(err) {
        // WRONGPASS 에러의 경우 재연결 시도하지 않음
        if (err.message.includes('WRONGPASS') || err.message.includes('NOAUTH')) {
          return false;
        }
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
      this.connectionAttempted = true;
    });

    this.client.on('error', (err) => {
      const now = Date.now();
      // 1분마다만 에러 로그 출력
      if (now - this.lastErrorTime > this.ERROR_LOG_INTERVAL) {
        console.error('❌ Redis error:', err.message);
        if (err.message.includes('WRONGPASS') || err.message.includes('NOAUTH')) {
          console.error('💡 Check REDIS_PASSWORD environment variable');
        }
        this.lastErrorTime = now;
      }
      this.isConnected = false;
    });

    this.client.on('close', () => {
      if (this.isConnected) {
        console.log('⚠️  Redis connection closed');
      }
      this.isConnected = false;
    });

    // 초기 연결 시도
    this.connect();
  }

  private async connect() {
    if (!this.client || this.connectionAttempted) {
      return;
    }

    try {
      await this.client.connect();
    } catch (error) {
      // 초기 연결 실패는 조용히 처리 (에러 핸들러에서 로깅됨)
      this.connectionAttempted = true;
    }
  }

  isReady(): boolean {
    return this.isConnected && this.client !== null;
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.isConnected || !this.client) {
      return null;
    }

    try {
      const data = await this.client.get(key);
      if (!data) {
        return null;
      }
      return JSON.parse(data) as T;
    } catch (error) {
      const now = Date.now();
      if (now - this.lastErrorTime > this.ERROR_LOG_INTERVAL) {
        console.error(`❌ Redis GET error for key ${key}:`, error);
        this.lastErrorTime = now;
      }
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    if (!this.isConnected || !this.client) {
      return;
    }

    try {
      const ttlSeconds = Math.floor(ttlMs / 1000);
      await this.client.setex(key, ttlSeconds, JSON.stringify(value));
    } catch (error) {
      const now = Date.now();
      if (now - this.lastErrorTime > this.ERROR_LOG_INTERVAL) {
        console.error(`❌ Redis SET error for key ${key}:`, error);
        this.lastErrorTime = now;
      }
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
