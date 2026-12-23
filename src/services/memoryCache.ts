/**
 * Cache LRU em RAM com TTL e Deduplicação In-Flight (Zero dependências externas):
 * - Limita o uso máximo de memória via despejo do item menos usado recentemente (LRU).
 * - Evita chamadas duplicadas simultâneas (`inFlight`): se 2 slots pedem o mesmo tópico
 *   no mesmo milissegundo, ambos aguardam 1 única Promise compartilhada!
 * - Não armazena `null`/`undefined` de falhas transitórias quando `cacheNullValues = false`.
 */
export interface MemoryCacheStats {
  name: string;
  size: number;
  maxEntries: number;
  hits: number;
  misses: number;
  deduped: number;
  evictions: number;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export function normalizeCacheKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export class LruTtlMemoryCache<T> {
  private readonly name: string;
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly inFlight = new Map<string, Promise<T>>();

  private hits = 0;
  private misses = 0;
  private deduped = 0;
  private evictions = 0;

  constructor(name: string, maxEntries: number, ttlMs: number) {
    this.name = name;
    this.maxEntries = Math.max(1, maxEntries);
    this.ttlMs = Math.max(1000, ttlMs);
  }

  get(key: string): { found: boolean; value: T | undefined } {
    const entry = this.store.get(key);
    if (!entry) {
      return { found: false, value: undefined };
    }

    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return { found: false, value: undefined };
    }

    // Reinsere no final do Map para manter a ordem LRU (mais recente no fim)
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits++;
    return { found: true, value: entry.value };
  }

  set(key: string, value: T, customTtlMs?: number): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
        this.evictions++;
      }
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + (customTtlMs ?? this.ttlMs),
    });
  }

  /**
   * Busca no cache em RAM -> se não houver, reutiliza requisição em andamento (`inFlight`)
   * -> senão executa `loader()` uma única vez.
   */
  async getOrLoad(
    key: string,
    loader: () => Promise<T>,
    options?: { shouldCache?: (value: T) => boolean; customTtlMs?: number }
  ): Promise<T> {
    const cached = this.get(key);
    if (cached.found) {
      return cached.value as T;
    }

    const pending = this.inFlight.get(key);
    if (pending) {
      this.deduped++;
      return pending;
    }

    this.misses++;
    const promise = loader()
      .then((value) => {
        const shouldSave = options?.shouldCache ? options.shouldCache(value) : true;
        if (shouldSave) {
          this.set(key, value, options?.customTtlMs);
        }
        return value;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
    this.inFlight.clear();
  }

  getStats(): MemoryCacheStats {
    return {
      name: this.name,
      size: this.store.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      deduped: this.deduped,
      evictions: this.evictions,
    };
  }
}
