/*
 * This file is part of SudoBot.
 *
 * Copyright (C) 2021, 2022, 2023, 2024, 2025 OSN Developers.
 *
 * SudoBot is free software; you can redistribute it and/or modify it
 * under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * SudoBot is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with SudoBot. If not, see <https://www.gnu.org/licenses/>.
 */

import Application from "@framework/app/Application.js";
import Command from "@framework/commands/Command.js";
import CommandContextType from "@framework/commands/CommandContextType.js";
import Context from "@framework/commands/Context.js";
import InteractionContext from "@framework/commands/InteractionContext.js";
import LegacyContext from "@framework/commands/LegacyContext.js";
import { Inject } from "@framework/container/Inject.js";
import CommandRateLimiter from "@framework/security/CommandRateLimiter.js";
import Service from "@framework/services/Service.js";
import type { HasEventListeners } from "@framework/types/HasEventListeners.js";
import { isDevelopmentMode } from "@framework/utils/utils.js";
import { ServiceID } from "@main/core/ServiceID.js";
import { getEnv } from "@main/env/env.js";
import AppCommandRateLimiter from "@main/security/AppCommandRateLimiter.js";
import {
    calculateShardId,
    ChatInputCommandInteraction,
    Collection,
    ContextMenuCommandInteraction,
    Message,
    PartialMessage,
    time
} from "discord.js";
import ConfigurationManagerService, { ConfigurationType } from "./ConfigurationManagerService.js";

class CommandManagerService extends Service implements HasEventListeners {
    public override readonly name: string = ServiceID.COMMAND_MANAGER;
    public readonly commands = new Collection<string, Command>();
    public readonly ratelimiter: CommandRateLimiter;

    private readonly configurationManagerService: ConfigurationManagerService;

    public constructor(application: Application, @Inject() configurationManagerService: ConfigurationManagerService) {
        super(application);

        this.configurationManagerService = configurationManagerService;
        this.ratelimiter = new AppCommandRateLimiter(
            {
                maxhits: 30,
                timeframe: 30_000
            },
            this.configurationManagerService
        );
    }

    public register(command: Command, group?: string) {
        this.commands.set(command.name, command);

        if (group && !command.group) {
            Object.defineProperty(command, "group", { value: group });
        }

        for (const alias of command.aliases) {
            this.commands.set(alias, command);
        }
    }

    public run(message: Message | ChatInputCommandInteraction | ContextMenuCommandInteraction): Promise<boolean> {
        if (message instanceof Message) {
            return this.runFromMessage(message);
        }

        return this.runFromInteraction(message);
    }

    private async runFromMessage(message: Message): Promise<boolean> {
        const config = await this.configurationManagerService.get(
            message.inGuild() ? ConfigurationType.Guild : ConfigurationType.DirectMessage,
            message.guildId || message.channelId
        );
        const prefix = config.commands?.prefix || "-";

        if (!message.content?.startsWith(prefix)) {
            return false;
        }

        const commandContent = message.content.slice(prefix.length);
        const argv = commandContent.split(/\s+/);
        const [commandName, ...args] = argv;
        const command = this.commands.get(commandName);

        if (!command || !command.contexts.includes(CommandContextType.Legacy)) {
            return false;
        }

        await this.callCommandRun(
            command,
            new LegacyContext(this.application, message, commandName, commandContent, argv, args)
        );

        return true;
    }

    private async runFromInteraction(
        interaction: ChatInputCommandInteraction | ContextMenuCommandInteraction
    ): Promise<boolean> {
        const command = this.commands.get(interaction.commandName);

        if (!command || !command.contexts.includes(CommandContextType.Interactive)) {
            return false;
        }

        await this.callCommandRun(command, new InteractionContext(this.application, interaction));
        return true;
    }

    private async callCommandRun(command: Command, context: Context) {
        if (!(await this.ratelimiter.tryHit(command, context))) {
            let message: string;

            if (isDevelopmentMode()) {
                message = `You are being rate limited: please try again in ${time(Math.round((await this.ratelimiter.limitedUntil(command, context)) / 1000), "R")}.`;
            } else {
                message = "You are being rate limited: please try again later.";
            }

            await context.error(message);
            return;
        }

        await command.run(context);
    }

    public async sync({ homeGuild }: SyncOptions): Promise<number> {
        const commands = [];

        for (const [key, command] of this.commands) {
            if (key !== command.name) {
                continue;
            }

            const built = command.build();
            commands.push(...(Array.isArray(built) ? built : [built]).map(c => c.toJSON()));
        }

        if (homeGuild) {
            const guild = this.application.client.guilds.cache.get(getEnv().SUDOBOT_HOME_GUILD_ID);

            if (!guild) {
                this.logger.debug("Home guild not found, skipping");
                return 0;
            }

            const { size } = await guild.commands.set(commands);
            this.logger.info(`Successfully updated ${size} application guild commands`);
            return size;
        } else {
            const application = this.application.client.application;

            if (!application) {
                this.logger.debug("Application not found, skipping");
                return 0;
            }

            const { size } = await application.commands.set(commands);
            this.logger.info(`Successfully updated ${size} application commands`);
            return size;
        }
    }

    public async onClientReady(): Promise<void> {
        const updateMode = globalThis.optionValues.update;
        const isDevMode = isDevelopmentMode();

        if (isDevMode || updateMode) {
            const homeGuild = updateMode ? updateMode === "local" : isDevMode;

            if (
                (homeGuild &&
                    !this.client.ws.shards.has(
                        calculateShardId(getEnv().SUDOBOT_HOME_GUILD_ID, this.application.totalShardCount)
                    )) ||
                (!homeGuild && !this.client.ws.shards.has(0))
            ) {
                return;
            }

            try {
                await this.sync({
                    homeGuild: updateMode ? updateMode === "local" : isDevMode
                });
            } catch (error) {
                this.logger.error(error);
            }
        }
    }

    public async onMessageCreate(message: Message<boolean>): Promise<void> {
        try {
            await this.runFromMessage(message);
        } catch (error) {
            this.application.logger.error(error);
        }
    }

    public async onMessageUpdate(
        _oldMessage: Message<boolean> | PartialMessage<boolean>,
        newMessage: Message<boolean> | PartialMessage<boolean>
    ): Promise<void> {
        if (newMessage.partial) {
            /* Ignore partial messages, their edits does not need to re-trigger commands. */
            return;
        }

        const config = await this.configurationManagerService.get(
            newMessage.inGuild() ? ConfigurationType.Guild : ConfigurationType.DirectMessage,
            newMessage.guildId || newMessage.channelId
        );

        if (!config?.commands?.rerun_on_message_edit) {
            return;
        }

        try {
            await this.runFromMessage(newMessage);
        } catch (error) {
            this.application.logger.error(error);
        }
    }

    public async onCommandInteractionCreate(
        interaction: ChatInputCommandInteraction | ContextMenuCommandInteraction
    ): Promise<void> {
        try {
            await this.runFromInteraction(interaction);
        } catch (error) {
            this.application.logger.error(error);
        }
    }
}

export type SyncOptions = {
    homeGuild?: boolean;
};

export default CommandManagerService;
