const cache = new Map();
const MAX_SIZE = 100;

function cacheGet(key) {
    return cache.get(key);
}

function cachePut(key, answer, sources, multiDoc) {
    if (cache.size >= MAX_SIZE) {
        // Simple eviction: clear oldest
        const firstKey = cache.keys().next().value;
        cache.delete(firstKey);
    }
    cache.set(key, { answer, sources, multiDoc });
}

function clearCache() {
    cache.clear();
}

async function clearCacheForFile(filename) {
    for (let [key, value] of cache.entries()) {
        if (value.sources && value.sources.includes(filename)) {
            cache.delete(key);
        }
    }
}

function getCacheStats() {
    return { size: cache.size, maxSize: MAX_SIZE };
}

module.exports = { cacheGet, cachePut, clearCache, clearCacheForFile, getCacheStats };
