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

import { Inject } from "@framework/container/Inject.js";
import EventListener from "@framework/events/EventListener.js";
import { Events } from "@framework/types/ClientEvents.js";
import AuditLoggingService from "@main/services/AuditLoggingService.js";
import CommandManagerService from "@main/services/CommandManagerService.js";
import RuleModerationService from "@main/services/RuleModerationService.js";
import { LogEventType } from "@schemas/all.js";
import { Message, MessageType, PartialMessage } from "discord.js";

class MessageUpdateEventListener extends EventListener<Events.MessageUpdate> {
    public override readonly type = Events.MessageUpdate;

    private readonly supportedTypes = [MessageType.Default, MessageType.Reply, MessageType.ThreadStarterMessage];

    @Inject()
    private readonly commandManagerService!: CommandManagerService;

    @Inject()
    private readonly ruleModerationService!: RuleModerationService;

    @Inject()
    private readonly auditLoggingService!: AuditLoggingService;

    public override async onEvent(
        oldMessage: Message<boolean> | PartialMessage<boolean>,
        newMessage: Message<boolean> | PartialMessage<boolean>
    ): Promise<void> {
        if (
            !newMessage.author ||
            newMessage.author.bot ||
            (newMessage.type !== null && !this.supportedTypes.includes(newMessage.type)) ||
            newMessage.content === oldMessage.content
        ) {
            return;
        }

        if (newMessage.inGuild()) {
            const result = await this.ruleModerationService.moderateMessage(newMessage);

            await this.auditLoggingService.emitLogEvent(
                newMessage.guildId,
                LogEventType.MessageUpdate,
                oldMessage as Message<true> | PartialMessage<true>,
                newMessage
            );

            if (!result.passed) {
                return; /* Abort if message is moderated. */
            }
        }

        await this.commandManagerService.onMessageUpdate(oldMessage, newMessage);
    }
}

export default MessageUpdateEventListener;
