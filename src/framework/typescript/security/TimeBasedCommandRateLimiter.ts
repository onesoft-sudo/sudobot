import type Command from "@framework/commands/Command.js";
import type Context from "@framework/commands/Context.js";
import type { CommandRateLimitConfiguration } from "@framework/security/CommandRateLimitConfiguration.js";
import type CommandRateLimiter from "@framework/security/CommandRateLimiter.js";
import CommandRateLimitError from "@framework/security/CommandRateLimitError.js";
import type { Awaitable, Snowflake } from "discord.js";
import { Collection } from "discord.js";

type CommandHit = {
    count: number;
    firstHitTimestamp: number;
    lastHitTimestamp: number;
    config: Readonly<CommandRateLimitConfiguration>;
};

class TimeBasedCommandRateLimiter implements CommandRateLimiter {
    protected readonly localHits = new Collection<`${"g" | "c"}::${Snowflake}::${Snowflake}::${string}`, CommandHit>();
    protected readonly defaultConfiguration: Readonly<CommandRateLimitConfiguration>;

    public constructor(defaultConfiguration: CommandRateLimitConfiguration) {
        this.defaultConfiguration = defaultConfiguration;

        setInterval(() => {
            this.localHits.sweep(hit => {
                if (Date.now() - hit.lastHitTimestamp > hit.config.timeframe) {
                    return true;
                }

                return false;
            });
        }, 60_000);
    }

    public static compareRates(
        config1: CommandRateLimitConfiguration,
        config2: CommandRateLimitConfiguration
    ): -1 | 0 | 1 {
        const rateFraction1 = config1.maxhits / config1.timeframe;
        const rateFraction2 = config2.maxhits / config2.timeframe;
        return Math.sign(rateFraction1 - rateFraction2) as -1 | 0 | 1;
    }

    protected async getLocalHit(command: Command, context: Context) {
        let hit = this.localHits.get(
            `${context.guildId ? (`g::${context.guildId}` as const) : (`c::${context.channelId}` as const)}::${context.userId}::${command.name}`
        );

        if (hit && Date.now() - hit.firstHitTimestamp <= hit.config.timeframe) {
            return hit;
        }

        hit = await this.initializeLocalHit(command, context);
        this.localHits.set(
            `${context.guildId ? (`g::${context.guildId}` as const) : (`c::${context.channelId}` as const)}::${context.userId}::${command.name}`,
            hit
        );

        return hit;
    }

    protected initializeLocalHit(command: Command, _context: Context): Awaitable<CommandHit> {
        const now = Date.now();

        return {
            count: 0,
            firstHitTimestamp: now,
            lastHitTimestamp: now,
            config: command.ratelimit ?? this.defaultConfiguration
        };
    }

    protected checkLimited(hit: CommandHit) {
        return hit.count >= hit.config.maxhits && Date.now() - hit.firstHitTimestamp <= hit.config.timeframe;
    }

    public async tryHit(command: Command, context: Context): Promise<boolean> {
        const localHit = await this.getLocalHit(command, context);
        let ret = true;

        if (this.checkLimited(localHit)) {
            ret = false;
        } else {
            localHit.lastHitTimestamp = Date.now();
            localHit.count++;
        }

        return ret;
    }

    public async hit(command: Command, context: Context): Promise<void> {
        if (!(await this.tryHit(command, context))) {
            throw new CommandRateLimitError(command);
        }
    }

    public resetLocalHits(command: Command, context: Context): Awaitable<void> {
        this.localHits.delete(
            `${context.guildId ? (`g::${context.guildId}` as const) : (`c::${context.channelId}` as const)}::${context.userId}::${command.name}`
        );
    }

    public async limitedUntil(command: Command, context: Context): Promise<number> {
        const localHit = await this.getLocalHit(command, context);
        let time = 0;

        if (localHit && this.checkLimited(localHit)) {
            time = Math.max(time, localHit.firstHitTimestamp + localHit.config.timeframe);
        }

        return time;
    }
}

export default TimeBasedCommandRateLimiter;
