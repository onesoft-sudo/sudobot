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

import type Application from "@framework/app/Application.js";
import type RichEmbedBuilder from "@framework/embed/RichEmbedBuilder.js";
import type { If } from "@framework/types/Utils.js";
import { emoji } from "@framework/utils/emoji.js";
import type { Guild, GuildMember, InteractionDeferReplyOptions, Snowflake } from "discord.js";
import {
    type ChatInputCommandInteraction,
    type ContextMenuCommandInteraction,
    type InteractionEditReplyOptions,
    type InteractionReplyOptions,
    Message,
    type MessageCreateOptions
} from "discord.js";
import CommandContextType from "./CommandContextType.js";
import type InteractionContext from "./InteractionContext.js";
import type LegacyContext from "./LegacyContext.js";

export type ContextReplyOptions = InteractionReplyOptions | InteractionEditReplyOptions | MessageCreateOptions | string;

abstract class Context<T extends CommandContextType = CommandContextType, G extends boolean = boolean> {
    public abstract readonly type: T;
    public abstract commandMessage: ChatInputCommandInteraction | ContextMenuCommandInteraction | Message<G>;
    public abstract commandName: string;
    public readonly application: Application;

    public constructor(application: Application) {
        this.application = application;
    }

    public abstract defer(options?: InteractionDeferReplyOptions): Promise<void>;
    public abstract reply(options: ContextReplyOptions): Promise<Message<boolean>>;
    public abstract replyRichEmbed(...richEmbeds: RichEmbedBuilder[]): Promise<Message<boolean>>;

    public get me(): GuildMember | null {
        return this.commandMessage.guild?.members.me ?? null;
    }

    public isLegacy(): this is LegacyContext {
        return this.type === CommandContextType.Legacy;
    }

    public isInteractive(): this is InteractionContext {
        return this.type === CommandContextType.Interactive;
    }

    public get member() {
        return this.commandMessage.member as If<G, GuildMember, GuildMember | null>;
    }

    public get user() {
        return this.commandMessage instanceof Message ? this.commandMessage.author : this.commandMessage.user;
    }

    public get guild() {
        return this.commandMessage.guild as If<G, Guild, Guild | null>;
    }

    public get channel() {
        return this.commandMessage.channel;
    }

    public get guildId() {
        return this.commandMessage.guildId as If<G, Snowflake, Snowflake | null>;
    }

    public get channelId() {
        return this.commandMessage.channelId;
    }

    public get userId() {
        return this.user.id;
    }

    public emoji(name: string) {
        return emoji(this.application, name);
    }

    public error(options: ContextReplyOptions): Promise<Message<boolean>> {
        const newOptions =
            typeof options === "string"
                ? {
                      content: `${emoji(this.application, "error")} ${options}`,
                      allowedMentions: {
                          parse: [],
                          roles: [],
                          users: []
                      }
                  }
                : {
                      allowedMentions: {
                          parse: [],
                          roles: [],
                          users: []
                      },
                      ...options,
                      content: `${emoji(this.application, "error")} ${options.content}`
                  };

        return this.reply(newOptions);
    }

    public success(options: ContextReplyOptions): Promise<Message<boolean>> {
        const newOptions =
            typeof options === "string"
                ? {
                      content: `${emoji(this.application, "check")} ${options}`,
                      allowedMentions: {
                          parse: [],
                          roles: [],
                          users: []
                      }
                  }
                : {
                      allowedMentions: {
                          parse: [],
                          roles: [],
                          users: []
                      },
                      ...options,
                      content: `${emoji(this.application, "check")} ${options.content}`
                  };

        return this.reply(newOptions);
    }

    public inGuild(): this is Context<T, true> {
        return this.commandMessage.inGuild();
    }
}

export default Context;
