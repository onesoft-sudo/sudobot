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
import LayeredPermissionManager from "@main/security/LayeredPermissionManager.js";
import LeveledPermissionManager from "@main/security/LeveledPermissionManager.js";
import PermissionManagerService from "@main/services/PermissionManagerService.js";
import { GuildMember } from "discord.js";

class GuildMemberUpdateEventListener extends EventListener<Events.GuildMemberUpdate> {
    public override readonly type = Events.GuildMemberUpdate;

    @Inject()
    private readonly permissionManagerService!: PermissionManagerService;

    public override async onEvent(oldMember: GuildMember, newMember: GuildMember): Promise<void> {
        const manager = await this.permissionManagerService.getPermissionManager();

        if (manager instanceof LeveledPermissionManager || manager instanceof LayeredPermissionManager) {
            manager.onMemberUpdate(oldMember, newMember);
        }
    }
}

export default GuildMemberUpdateEventListener;
