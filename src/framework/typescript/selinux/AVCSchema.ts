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

import type { Snowflake } from "discord.js";
import { z } from "zod";
import {
    PolicyModuleTypeLabelCommonPatternSchema,
    PolicyModuleTypeLabelMemberPatternSchema
} from "./PolicyModuleSchema.js";

export const AVCSchema = z.object({
    details: z.object({
        version: z.int().min(0)
    }),
    typeLabelPatterns: z.object({
        members: z.array(PolicyModuleTypeLabelCommonPatternSchema),
        roles: z.array(PolicyModuleTypeLabelCommonPatternSchema),
        channels: z.array(PolicyModuleTypeLabelCommonPatternSchema),
        memberPatterns: z.array(PolicyModuleTypeLabelMemberPatternSchema)
    }),
    mapTypes: z.map(z.int(), z.string()).min(1),
    allowTypes: z.map(z.int(), z.bigint()),
    denyTypes: z.map(z.int(), z.bigint()),
    allowTypesOnTargets: z.map(z.bigint(), z.bigint()),
    denyTypesOnTargets: z.map(z.bigint(), z.bigint()),
    mapTypeIds: z.map(z.string(), z.int()).min(1),
    entityContexts: z.map(z.string(), z.int()),
    nextTypeId: z.int().min(1)
});

export const CacheSchema = z.object({
    avc: AVCSchema,
    modules: z.any()
});

export type AVCType = Pick<z.infer<typeof AVCSchema>, "details" | "nextTypeId" | "typeLabelPatterns"> & {
    mapTypes: Map<number, string>;
    mapTypeIds: Map<string, number>;
    allowTypes: Map<number, bigint>;
    denyTypes: Map<number, bigint>;
    allowTypesOnTargets: Map<bigint, bigint>;
    denyTypesOnTargets: Map<bigint, bigint>;
    entityContexts: Map<Snowflake, number>;
};
