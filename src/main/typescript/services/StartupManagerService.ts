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

import FileSystem from "@framework/polyfills/FileSystem.js";
import Service from "@framework/services/Service.js";
import { emoji } from "@framework/utils/emoji.js";
import { fetchChannel, fetchMessage } from "@framework/utils/entities.js";
import { isDiscordAPIError } from "@framework/utils/errors.js";
import { isInShards } from "@framework/utils/shard.js";
import { noOperation } from "@framework/utils/utils.js";
import { ServiceID } from "@main/core/ServiceID.js";
import { chunkedString, systemPrefix } from "@main/utils/utils.js";
import axios from "axios";
import { ActivityType, Colors, escapeCodeBlock, WebhookClient, type APIEmbed, type Snowflake } from "discord.js";
import { mkdir, rm } from "fs/promises";
import path from "path";
import { setTimeout } from "timers/promises";
import ConfigurationManagerService from "./ConfigurationManagerService.js";

const { ERROR_WEBHOOK_URL } = process.env;

class StartupManagerService extends Service {
    public override readonly name: string = ServiceID.STARTUP_MANAGER;

    public override preboot(): void {
        axios.defaults.headers.common["Accept-Encoding"] = "gzip";
    }

    public override async boot(): Promise<void> {
        await mkdir(systemPrefix("tmp"), { recursive: true });
        await mkdir(systemPrefix("config/by-id"), { recursive: true });
        await mkdir(systemPrefix("storage/attachments"), {
            recursive: true
        });
        await mkdir(systemPrefix("installed_extensions"), {
            recursive: true
        });
        this.setupErrorHandlers();

        this.application.ipc.onMessage(data => {
            if (typeof data === "object" && data && "type" in data && data.type === "control:restart") {
                if (this.application.shards.join(":") === (data as unknown as { shards: number[] }).shards.join(":")) {
                    return;
                }

                process.exit((data as unknown as { code: number }).code);
            }
        });
    }

    public async onReady() {
        const restartJsonFile = path.join(systemPrefix("tmp"), "restart.json");

        if (await FileSystem.exists(restartJsonFile)) {
            this.application.logger.info("Found restart.json file: ", restartJsonFile);

            respond: try {
                const { guildId, messageId, channelId, time, metadata } = (await FileSystem.readFileContents(
                    restartJsonFile,
                    {
                        json: true
                    }
                )) as {
                    guildId?: string;
                    messageId?: string;
                    channelId?: string;
                    time: number;
                    metadata: unknown;
                };

                if (
                    !guildId ||
                    !channelId ||
                    !messageId ||
                    !isInShards(this.application.shards, this.application.totalShardCount, guildId)
                ) {
                    break respond;
                }

                const guild = this.application.client.guilds.cache.get(guildId);

                if (!guild) {
                    break respond;
                }

                const channel = await fetchChannel(guild, channelId);

                if (!channel || !channel.isTextBased()) {
                    break respond;
                }

                const message = await fetchMessage(channel, messageId);

                if (!message) {
                    break respond;
                }

                if (metadata === "update") {
                    await message.edit({
                        embeds: [
                            {
                                author: {
                                    name: "System Update",
                                    icon_url: this.application.client.user?.displayAvatarURL() ?? undefined
                                },
                                color: Colors.Green,
                                description: `${emoji(this.application, "check")} System update successful. (took ${((Date.now() - time) / 1000).toFixed(2)}s)`,
                                timestamp: new Date().toISOString()
                            }
                        ]
                    });
                } else {
                    await message.edit({
                        embeds: [
                            {
                                color: Colors.Green,
                                description: `### ${emoji(this.application, "restart")} System Restart\n${emoji(
                                    this.application,
                                    "check"
                                )} Operation completed. (took ${((Date.now() - time) / 1000).toFixed(2)}s)`
                            }
                        ]
                    });
                }
            } catch (e) {
                this.application.logger.error(e);
            }

            rm(restartJsonFile).catch(this.application.logger.error);
        }

        if (this.application.shards.includes(0)) {
            const { presence } = this.application.service(ConfigurationManagerService).systemConfig;

            this.application.client.user?.setPresence({
                activities: [
                    {
                        name: presence?.name ?? "over the server",
                        type: ActivityType[presence?.type ?? "Watching"],
                        url: presence?.url
                    }
                ],
                status: presence?.status ?? "dnd"
            });
        }
    }

    public requestRestart({ channelId, guildId, message, messageId, waitFor, metadata }: RestartOptions = {}) {
        setTimeout(waitFor)
            .then(async () => {
                const restartJsonFile = path.join(systemPrefix("tmp"), "restart.json");

                await FileSystem.writeFileContents(
                    restartJsonFile,
                    JSON.stringify({
                        guildId,
                        channelId,
                        messageId,
                        message,
                        time: Date.now(),
                        metadata
                    })
                );

                this.application.logger.info("Restart requested. Shutting down...");

                if (message) {
                    this.application.logger.info(`Broadcasted Message: ${message}`);
                }

                const code = this.application.service(ConfigurationManagerService).systemConfig.restart_exit_code;
                await this.application.ipc.broadcast({
                    type: "control:restart",
                    code,
                    shards: this.application.shards
                });

                process.exit(code);
            })
            .catch(this.application.logger.error);

        return message;
    }

    private async sendErrorLog(content: string) {
        const url = ERROR_WEBHOOK_URL;

        if (!url) {
            return;
        }

        const client = new WebhookClient({
            url
        });
        const chunks = chunkedString(content, 4000);
        const embeds: APIEmbed[] = [
            {
                title: "Fatal error",
                color: 0xf14a60,
                description: "```" + escapeCodeBlock(chunks[0]) + "```"
            }
        ];

        if (chunks.length > 1) {
            for (let i = 1; i < chunks.length; i++) {
                embeds.push({
                    color: 0xf14a60,
                    description: "```" + escapeCodeBlock(chunks[i]) + "```",
                    timestamp: i === chunks.length - 1 ? new Date().toISOString() : undefined
                });
            }
        } else {
            embeds[0].timestamp = new Date().toISOString();
        }

        for (const embed of embeds) {
            await client
                .send({
                    embeds: [embed]
                })
                .catch(this.application.logger.error);
        }
    }

    private errorToString(error: Error): string {
        return `${error.stack}${"code" in error ? `\nCode: ${error.code}` : ""}${error.cause ? `\nCaused by: ${error.cause instanceof Error ? this.errorToString(error.cause) : `${JSON.stringify(error.cause, null, 2)}`}` : ""}`;
    }

    private setupErrorHandlers() {
        process.on("unhandledRejection", reason => {
            process.removeAllListeners("unhandledRejection");
            this.application.logger.error(reason);
            this.sendErrorLog(
                `Unhandled promise rejection:\n${
                    isDiscordAPIError(reason)
                        ? `Method: ${reason.method}\nEndpoint: ${reason.url}\nStatus: ${reason.status}\n` +
                          this.errorToString(reason)
                        : reason instanceof Error
                          ? this.errorToString(reason)
                          : typeof reason === "string" || typeof (reason as string | undefined)?.toString === "function"
                            ? escapeCodeBlock(
                                  (reason as string | undefined)?.toString
                                      ? (reason as string).toString()
                                      : (reason as string)
                              )
                            : (reason as string)
                }`
            )
                .catch(noOperation)
                .finally(() => process.exit(-1));
        });

        process.on("uncaughtException", (error: Error) => {
            process.removeAllListeners("uncaughtException");
            this.application.logger.error(error);
            this.sendErrorLog(
                error.stack ?? `Uncaught ${error.name.trim() === "" ? "Error" : error.name}: ${error.message}`
            )
                .catch(noOperation)
                .finally(() => process.exit(-1));
        });
    }
}

type RestartOptions = {
    message?: string;
    waitFor?: number;
    channelId?: Snowflake;
    guildId?: Snowflake;
    messageId?: Snowflake;

    /**
     * Metadata to store in the restart.json file.
     */
    metadata?: unknown;
};

export default StartupManagerService;
