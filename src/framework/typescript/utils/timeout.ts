const TIMEOUT_MAX = 2 ** 31 - 1;

const timerSymbol: unique symbol = Symbol("LongTimer");

export type LongTimer =
    | `${number}::${number}::${number}`
    | {
          [timerSymbol]: typeof timerSymbol;
      };

const timerMap = new Map<LongTimer, Timer>();
const nextTimerId = 0;

export const setLongTimeout = <T extends unknown[]>(
    callback: (...args: T) => unknown,
    targetTimestamp: Date | number,
    ...args: T
): LongTimer => {
    const timestamp = typeof targetTimestamp === "number" ? targetTimestamp : targetTimestamp.getTime();
    const id = `${nextTimerId}::${Math.round(Math.random() * 100000)}::${Date.now()}` as LongTimer;

    if (timestamp < 100_000_000) {
        throw new Error("Unexpected low number as timestamp: " + timestamp);
    }

    const handler = () => {
        const now = Date.now();

        if (timestamp <= now) {
            try {
                callback(...args);
            } finally {
                timerMap.delete(id);
            }

            return;
        }

        const nextDelay = Math.min(timestamp - now, TIMEOUT_MAX);
        timerMap.set(id, setTimeout(handler, nextDelay < 0 ? 0 : nextDelay));
    };

    const nextDelay = Math.min(timestamp - Date.now(), TIMEOUT_MAX);
    timerMap.set(id, setTimeout(handler, nextDelay < 0 ? 0 : nextDelay));
    return id;
};

export const clearLongTimeout = (id: LongTimer) => {
    const timer = timerMap.get(id);

    if (timer !== undefined) {
        clearTimeout(timer);
        timerMap.delete(id);
    }
};
