export function randomInt(max, randomSource = globalThis.crypto) {
  if (!Number.isInteger(max) || max <= 0) {
    throw new Error("randomInt 的最大值必須是正整數。");
  }
  if (randomSource && typeof randomSource.getRandomValues === "function") {
    const values = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / max) * max;
    do {
      randomSource.getRandomValues(values);
    } while (values[0] >= limit);
    return values[0] % max;
  }
  return Math.floor(Math.random() * max);
}

export function pickRandomObjectIds(count = 12, total = 80, randomSource) {
  if (count > total) {
    throw new Error("抽選數量不能大於物品總數。");
  }
  const pool = Array.from({ length: total }, (_, index) => index);
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1, randomSource);
    [pool[index], pool[swapIndex]] = [pool[swapIndex], pool[index]];
  }
  return pool.slice(0, count);
}
