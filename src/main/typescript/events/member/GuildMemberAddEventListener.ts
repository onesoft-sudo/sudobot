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
import InfractionManagerService from "@main/services/InfractionManagerService.js";
import { LogEventType } from "@schemas/all.js";
import { GuildMember } from "discord.js";

class GuildMemberAddEventListener extends EventListener<Events.GuildMemberAdd> {
    public override readonly type = Events.GuildMemberAdd;

    @Inject()
    private readonly infractionManagerService!: InfractionManagerService;

    @Inject()
    private readonly auditLoggingService!: AuditLoggingService;

    public override async onEvent(member: GuildMember): Promise<void> {
        await this.infractionManagerService.reapplyMuteIfNeeded(member);
        await this.auditLoggingService.emitLogEvent(member.guild.id, LogEventType.GuildMemberAdd, member);
    }
}

export default GuildMemberAddEventListener;
