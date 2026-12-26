import { OPTION_PRESENT_NO_ARG } from "@framework/arguments/ArgumentParser.js";
import type { ArgumentSchema } from "@framework/arguments/ArgumentSchema.js";
import type { ArgumentsOf, OptionsOf } from "@framework/arguments/ArgumentTypes.js";
import GuildMemberArgument from "@framework/arguments/GuildMemberArgument.js";
import RestStringArgument from "@framework/arguments/RestStringArgument.js";
import Command from "@framework/commands/Command.js";
import { CommandMode } from "@framework/commands/CommandMode.js";
import InteractionContext from "@framework/commands/InteractionContext.js";
import LegacyContext from "@framework/commands/LegacyContext.js";
import { Inject } from "@framework/container/Inject.js";
import InvalidStateError from "@framework/errors/InvalidStateError.js";
import InfractionManagerService from "@main/services/InfractionManagerService.js";
import { DefaultArgumentErrorMessages } from "@main/utils/DefaultArgumentErrorMessages.js";
import { DefaultArgumentRules } from "@main/utils/DefaultArgumentRules.js";
import { ChatInputCommandInteraction, CommandInteraction, Message, PermissionFlagsBits } from "discord.js";

class UnmuteCommand extends Command {
    public override readonly name = "unmute";
    public override readonly description = "Unmutes a member.";
    public override readonly aliases = [];
    public override readonly modes: CommandMode[] = [CommandMode.Guild];
    public override readonly permissions = [PermissionFlagsBits.ModerateMembers];

    public override readonly argumentSchema = {
        overloads: [
            {
                definitions: [
                    {
                        name: "member",
                        type: GuildMemberArgument,
                        errorMessages: GuildMemberArgument.defaultErrors,
                        description: "The target member."
                    },
                    {
                        name: "reason",
                        type: RestStringArgument,
                        rules: DefaultArgumentRules.Reason,
                        errorMessages: DefaultArgumentErrorMessages.Reason,
                        isOptional: true,
                        description: "Reason for this infraction."
                    }
                ],
                options: {
                    silent: {
                        short: "s",
                        description: "Whether to skip notifying the user."
                    }
                }
            }
        ]
    } as const satisfies ArgumentSchema;

    public override buildChatInput() {
        const builder = super.buildChatInput();

        builder
            .addUserOption(option => option.setName("member").setDescription("The target member").setRequired(true))
            .addStringOption(option => option.setName("reason").setDescription("Reason for this infraction"))
            .addBooleanOption(option =>
                option.setName("notify").setDescription("Whether to notify the user (default: true)")
            )
            .addAttachmentOption(option =>
                option.setName("attachment").setDescription("Additional attachment (if any)")
            );

        return builder;
    }

    @Inject()
    private readonly infractionManager!: InfractionManagerService;

    public override async execute(
        context: LegacyContext | InteractionContext<ChatInputCommandInteraction>,
        args: ArgumentsOf<UnmuteCommand>,
        options: OptionsOf<UnmuteCommand>
    ) {
        const { member, reason } = args;

        if (!context.inGuild()) {
            throw new InvalidStateError();
        }

        await context.defer();

        const attachments =
            context.commandMessage instanceof CommandInteraction && context.commandMessage.isChatInputCommand()
                ? context.commandMessage.options.getAttachment("attachment")
                    ? [context.commandMessage.options.getAttachment("attachment")!]
                    : undefined
                : context.commandMessage instanceof Message
                  ? [...context.commandMessage.attachments.values()]
                  : undefined;

        const notify = context.isInteractive()
            ? (context.commandMessage.options.getBoolean("notify") ?? true)
            : options.silent !== OPTION_PRESENT_NO_ARG;

        const result = await this.infractionManager.createUnmute({
            guildId: context.guildId,
            moderator: context.user,
            member,
            reason: reason ?? undefined,
            attachments,
            generateOverviewEmbed: true,
            notify
        });

        if (result.status === "failed") {
            await context.error(result.errorDescription ?? "Error occurred while removing the mute.");
            return;
        }

        await context.reply({ embeds: [result.overviewEmbed] });
    }
}

export default UnmuteCommand;
