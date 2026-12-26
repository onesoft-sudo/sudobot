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
import RestArgument from "@framework/arguments/RestArgument.js";
import type InteractionContext from "@framework/commands/InteractionContext.js";
import type LegacyContext from "@framework/commands/LegacyContext.js";
import ArgumentParseError from "./ArgumentParseError.js";
import type { ArgumentParserSchema } from "./ArgumentSchema.js";
import { type ArgumentOverload, type ArgumentOverloadExtended } from "./ArgumentSchema.js";
import { ArgumentErrorType, InvalidArgumentError } from "./InvalidArgumentError.js";

type ParserContext = {
    args: readonly string[];
    context: LegacyContext | InteractionContext;
    schema: ArgumentParserSchema;
    isInteractive: boolean;
};

type OptionRecord = Record<string, string | ReadonlyArray<string | undefined> | undefined>;

type ParseStepResult<T extends object = Record<never, never>> = T & {
    error?: string;
};

export const OPTION_PRESENT_NO_ARG = `OPTION_NO_ARG_SENTINEL_${Math.round(Math.random() * 1000000000)}`;

class ArgumentParser {
    protected readonly application: Application;

    public constructor(application: Application) {
        this.application = application;
    }

    protected async parseFromInteraction(
        context: InteractionContext,
        schema: ArgumentParserSchema
    ): Promise<{
        args?: Record<string, unknown>;
        options?: Record<string, string | ReadonlyArray<string | undefined> | undefined>;
        overloadIndex?: number;
        errors?: string[];
    }> {
        const { overloads } = schema;
        const parserContext: ParserContext = {
            args: [],
            context,
            schema,
            isInteractive: true
        };

        const errors = [];
        const overload = overloads[schema.defaultIndex ?? 0];

        tryBlock: try {
            const result = await this.parseOverload(parserContext, overload);

            if (result.error) {
                errors.push(result.error);
                break tryBlock;
            }

            return { args: result.args, options: result.options, overloadIndex: schema.defaultIndex ?? 0 };
        } catch (error) {
            if (error instanceof ArgumentParseError || error instanceof InvalidArgumentError) {
                errors.push(error.message);
            } else {
                throw error;
            }
        }

        return {
            errors
        };
    }

    protected async parseFromLegacy(
        context: LegacyContext,
        schema: ArgumentParserSchema
    ): Promise<{
        args?: Record<string, unknown>;
        options?: Record<string, string | ReadonlyArray<string | undefined> | undefined>;
        overloadIndex?: number;
        errors?: string[];
    }> {
        const { overloads } = schema;
        const errors = [];

        for (let i = 0; i < overloads.length; i++) {
            const parserContext: ParserContext = {
                args: context.args,
                context,
                schema,
                isInteractive: false
            };

            const overload = overloads[i];

            try {
                const result = await this.parseOverload(parserContext, overload);

                if (result.error) {
                    errors.push(result.error);
                    continue;
                }

                return { args: result.args, options: result.options, overloadIndex: i };
            } catch (error) {
                if (error instanceof ArgumentParseError || error instanceof InvalidArgumentError) {
                    errors.push(error.message);
                    continue;
                }

                throw error;
            }
        }

        return {
            errors
        };
    }

    protected async parseOverload(
        parserContext: ParserContext,
        overload: Readonly<ArgumentOverloadExtended>
    ): Promise<
        ParseStepResult<{
            args?: Record<string, unknown>;
            options?: Record<string, string | ReadonlyArray<string | undefined> | undefined>;
        }>
    > {
        let errorString: string | undefined;

        enum ParserState {
            Begin,
            End,
            Argument,
            Option
        }

        type ParserOverloadContext = {
            args: Record<string, unknown>;
            state: ParserState;
            options: OptionRecord;
            index: number;
            definitionIndex: number;
            definitionTypeResumeIndex: number;
            abortOptionParsing: boolean;
        };

        const overloadContext: ParserOverloadContext = {
            args: Object.create(null),
            options: Object.create(null),
            state: ParserState.Begin,
            index: 0,
            definitionIndex: 0,
            definitionTypeResumeIndex: 0,
            abortOptionParsing: false
        };

        parseLoop: for (;;) {
            switch (overloadContext.state) {
                case ParserState.End:
                    break parseLoop;

                case ParserState.Begin:
                    if (overload.definitions.length === 0 || parserContext.isInteractive) {
                        overloadContext.state = ParserState.Option;
                    } else {
                        overloadContext.state = ParserState.Argument;
                    }

                    break;

                case ParserState.Option:
                    if (overloadContext.abortOptionParsing) {
                        throw new Error("State switch to OPTION while option parsing is aborted");
                    }

                    if (parserContext.isInteractive) {
                        if (
                            overload.options &&
                            parserContext.context.isInteractive() &&
                            parserContext.context.commandMessage.isChatInputCommand()
                        ) {
                            for (const [canonicalName, optionSchema] of Object.entries(overload.options)) {
                                const interactionOptionName = canonicalName.replaceAll("-", "_");

                                if (parserContext.context.commandMessage.options.get(interactionOptionName)) {
                                    const optionValue =
                                        optionSchema.argument === "required" || optionSchema.argument === "optional"
                                            ? parserContext.context.commandMessage.options.getString(
                                                  interactionOptionName,
                                                  true
                                              )
                                            : parserContext.context.commandMessage.options.getBoolean(
                                                  interactionOptionName,
                                                  true
                                              );

                                    const optionStringValue = !optionValue
                                        ? undefined
                                        : optionValue === true
                                          ? OPTION_PRESENT_NO_ARG
                                          : optionValue;

                                    if (optionStringValue) {
                                        overloadContext.options[canonicalName] = optionSchema.multiple
                                            ? [optionStringValue]
                                            : optionStringValue;
                                    }
                                }
                            }
                        }

                        overloadContext.abortOptionParsing = true;
                    } else {
                        if (overloadContext.index >= parserContext.args.length) {
                            break parseLoop;
                        }

                        while (parserContext.args?.[overloadContext.index]?.[0] === "-") {
                            if (parserContext.args[overloadContext.index] === "--") {
                                overloadContext.index++;
                                overloadContext.abortOptionParsing = true;
                                break;
                            }

                            const arg = parserContext.args[overloadContext.index];
                            const isLong = arg[1] === "-";
                            const optionNames = [];
                            let equalIndex = -1; /* Should only be set if isLong is true. */

                            if (isLong) {
                                equalIndex = arg.indexOf("=");
                                optionNames.push(equalIndex === -1 ? arg.slice(2) : arg.slice(2, equalIndex));
                            } else {
                                optionNames.push(...arg.slice(1).split(""));
                            }

                            overloadContext.index++; /* Advance for the current option, to the next argument. */

                            for (const optionName of optionNames) {
                                if (!overload.options || !(optionName in overload.optionsPlainMap)) {
                                    errorString = `Invalid option '${isLong ? "--" : "-"}${optionName}'`;
                                    break parseLoop;
                                }

                                const optionSchema = overload.optionsPlainMap[optionName];
                                const { canonicalName } = optionSchema;
                                let optionValue: string | undefined;

                                switch (optionSchema.argument) {
                                    case "required":
                                        optionValue =
                                            equalIndex === -1
                                                ? parserContext.args[overloadContext.index]?.startsWith("-")
                                                    ? undefined
                                                    : parserContext.args[overloadContext.index++]
                                                : arg.slice(equalIndex + 1);

                                        if (!optionValue) {
                                            errorString = `Option '${isLong ? "--" : "-"}${optionName}' requires an argument`;
                                            break parseLoop;
                                        }

                                        break;

                                    case "optional":
                                        optionValue = equalIndex === -1 ? undefined : arg.slice(equalIndex + 1);
                                        break;

                                    default:
                                        break;
                                }

                                const optionStringValue = optionValue || OPTION_PRESENT_NO_ARG;

                                if (optionStringValue) {
                                    if (canonicalName in overloadContext.options) {
                                        if (optionSchema.multiple) {
                                            (overloadContext.options[canonicalName] as Array<string>).push(
                                                optionStringValue
                                            );
                                        } else {
                                            errorString = `Cannot accept option '${isLong ? "--" : "-"}${optionName}' multiple times`;
                                            break parseLoop;
                                        }
                                    } else {
                                        overloadContext.options[canonicalName] = optionSchema.multiple
                                            ? [optionStringValue]
                                            : optionStringValue;
                                    }
                                }
                            }
                        }
                    }

                    overloadContext.state = ParserState.Argument;
                    break;

                case ParserState.Argument:
                    {
                        if (overloadContext.definitionIndex >= overload.definitions.length) {
                            overloadContext.state =
                                overloadContext.abortOptionParsing || parserContext.isInteractive
                                    ? ParserState.End
                                    : ParserState.Option;

                            continue parseLoop;
                        }

                        const definition = overload.definitions[overloadContext.definitionIndex];
                        const types = Array.isArray(definition.type) ? definition.type : [definition.type];
                        const name = definition.name;
                        let definitionErrorString: string | undefined;

                        if (!parserContext.isInteractive && overloadContext.index >= parserContext.args.length) {
                            if (definition.isOptional) {
                                overloadContext.args[name] = null;
                            } else {
                                errorString =
                                    definition.errorMessages?.[ArgumentErrorType.Required] ??
                                    `Argument '${name}' is required`;
                            }

                            break parseLoop;
                        }

                        if (types.length === 0) {
                            throw new Error(`Argument '${name}' does not have any type defined`);
                        }

                        const resumeIndex = overloadContext.definitionTypeResumeIndex;
                        overloadContext.definitionTypeResumeIndex = 0;

                        for (let i = resumeIndex; i < types.length; i++) {
                            const type = types[i];

                            if (
                                !parserContext.isInteractive &&
                                !overloadContext.abortOptionParsing &&
                                !(type.prototype instanceof RestArgument) &&
                                parserContext.args[overloadContext.index]?.[0] === "-"
                            ) {
                                overloadContext.definitionTypeResumeIndex = i;
                                overloadContext.state = ParserState.Option;
                                continue parseLoop;
                            }

                            if (
                                parserContext.context.isInteractive() &&
                                (parserContext.context.commandMessage.options.get(name) ?? null) === null
                            ) {
                                if (definition.isOptional) {
                                    overloadContext.args[name] = null;
                                } else {
                                    errorString =
                                        definition.errorMessages?.[ArgumentErrorType.Required] ??
                                        `Argument '${name}' is required`;
                                }
                            }

                            try {
                                const argument = parserContext.isInteractive
                                    ? await type.createFromInteraction({
                                          application: this.application,
                                          context: parserContext.context as InteractionContext,
                                          definition,
                                          name: definition.interactionName ?? definition.name,
                                          index: overloadContext.index,
                                          typeIndex: i
                                      })
                                    : await type.createFromLegacy({
                                          application: this.application,
                                          context: parserContext.context as LegacyContext,
                                          definition,
                                          argument: parserContext.args[overloadContext.index],
                                          index: overloadContext.index,
                                          typeIndex: i
                                      });

                                const value = argument.getValue();

                                overloadContext.args[name] = value;
                                overloadContext.index++;
                                overloadContext.definitionIndex++;
                                definitionErrorString = undefined;

                                if (argument.abortAfterParsing) {
                                    break parseLoop;
                                }
                            } catch (error) {
                                if (error instanceof ArgumentParseError || error instanceof InvalidArgumentError) {
                                    definitionErrorString =
                                        error instanceof InvalidArgumentError && error.meta.type !== undefined
                                            ? (definition.errorMessages?.[error.meta.type] ?? error.message)
                                            : error.message;

                                    continue;
                                }

                                throw error;
                            }
                        }

                        if (definitionErrorString) {
                            errorString = definitionErrorString;
                            break parseLoop;
                        }
                    }

                    break;
            }
        }

        if (errorString) {
            return {
                error: errorString
            };
        }

        return {
            args: overloadContext.args,
            options: overloadContext.options
        };
    }

    public async parse(context: LegacyContext | InteractionContext, schema: ArgumentParserSchema) {
        const result = context.isInteractive()
            ? await this.parseFromInteraction(context, schema)
            : await this.parseFromLegacy(context, schema);

        return {
            errors: result.errors,
            args: result.args,
            options: result.options
        };
    }

    public overloadSignatureToString(overload: ArgumentOverload) {
        let str = "";

        for (const [name, option] of Object.entries(overload.options ?? {})) {
            str += `[${option.short ? `-${option.short}|` : ""}--${name}${option.argument ? "=VALUE" : ""}] `;
        }

        for (const def of overload.definitions) {
            let typeString = "";

            if (Array.isArray(def.type)) {
                for (const type of def.type) {
                    typeString += `${typeString === "" ? "" : " | "}${type.name}`;
                }
            } else {
                typeString = def.type.name;
            }

            str += `${def.isOptional ? "[" : "<"}${def.name}: ${typeString}${def.isOptional ? "]" : ">"} `;
        }

        return str.trimEnd();
    }

    public createPlainOptionMap(sourceOptions: NonNullable<Readonly<ArgumentOverload["options"]>>) {
        const options = Object.create(null);

        for (const [optionName, config] of Object.entries(sourceOptions)) {
            options[optionName] = { ...config, canonicalName: optionName };

            if (config.short) {
                options[config.short] = { ...config, canonicalName: optionName };
            }
        }

        return options as ArgumentOverloadExtended["optionsPlainMap"];
    }
}

export default ArgumentParser;
