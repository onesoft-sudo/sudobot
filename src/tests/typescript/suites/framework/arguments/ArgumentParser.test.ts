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

import ArgumentParser, { OPTION_PRESENT_NO_ARG } from "@framework/arguments/ArgumentParser.js";
import { OptionDefinition } from "@framework/arguments/ArgumentSchema.js";
import IntegerArgument from "@framework/arguments/IntegerArgument.js";
import NumberArgument from "@framework/arguments/NumberArgument.js";
import RestStringArgument from "@framework/arguments/RestStringArgument.js";
import StringArgument from "@framework/arguments/StringArgument.js";
import LegacyContext from "@framework/commands/LegacyContext.js";
import { BeforeEach, TestCase } from "@tests/core/Test.js";
import { TestContext, TestSuite } from "@tests/core/TestSuite.js";
import Application from "@tests/mocks/core/Application.js";
import { createClient, createMessage } from "@tests/mocks/discord.js";
import { Client } from "discord.js";

@TestSuite
class ArgumentParserTest {
    private application!: Application;
    private client!: Client;

    @BeforeEach
    public initialize() {
        this.application = new Application({ projectRootDirectoryPath: "", rootDirectoryPath: "", version: "1" });
        this.client = createClient();
    }

    @TestCase
    public async itParsesBasicPrimitiveArguments({ expect }: TestContext) {
        const argumentParser = new ArgumentParser(this.application);
        const args = ["hi", "500", "hello-again", "9000.35"];
        const argv = ["test", ...args];
        const context = new LegacyContext(
            this.application,
            createMessage(this.client),
            argv[0],
            argv.join(" "),
            argv,
            args
        );
        const result = await argumentParser.parse(context, {
            overloads: [
                {
                    definitions: [
                        {
                            name: "str",
                            type: StringArgument
                        },
                        {
                            name: "val1",
                            type: IntegerArgument
                        },
                        {
                            name: "msg",
                            type: StringArgument
                        },
                        {
                            name: "val2",
                            type: NumberArgument
                        }
                    ],
                    optionsPlainMap: {}
                }
            ]
        });

        expect(result.errors).toBeUndefined();
        expect(result.args).toEqual({ str: args[0], val1: +args[1], msg: args[2], val2: +args[3] });
    }

    @TestCase
    public async itParsesBasicOptionsWithArguments({ expect }: TestContext) {
        const argumentParser = new ArgumentParser(this.application);
        const argStr = "hi";
        const argVal1 = 500;
        const argMsg = "hello-again";
        const argVal2 = 9000.35;
        const args = [
            "--begin",
            argStr,
            "--opt",
            "--optwitharg",
            "1",
            argVal1.toString(),
            "-cg",
            "-f",
            "-c",
            "--arg=5",
            argMsg,
            argVal2.toString()
        ];
        const argv = ["test", ...args];
        const context = new LegacyContext(
            this.application,
            createMessage(this.client),
            argv[0],
            argv.join(" "),
            argv,
            args
        );

        const optionSchema = {
            begin: {},
            opt: {},
            optwitharg: {
                argument: "required"
            },
            c: {
                short: "c",
                multiple: true
            },
            g: {
                short: "g"
            },
            f: { short: "f" },
            arg: {
                argument: "optional"
            }
        } satisfies Record<string, OptionDefinition>;

        const result = await argumentParser.parse(context, {
            overloads: [
                {
                    definitions: [
                        {
                            name: "str",
                            type: StringArgument
                        },
                        {
                            name: "val1",
                            type: IntegerArgument
                        },
                        {
                            name: "msg",
                            type: StringArgument
                        },
                        {
                            name: "val2",
                            type: NumberArgument
                        }
                    ],
                    optionsPlainMap: argumentParser.createPlainOptionMap(optionSchema),
                    options: optionSchema
                }
            ]
        });

        expect(result.errors).toBeUndefined();
        expect(result.args).toEqual({ str: argStr, val1: argVal1, msg: argMsg, val2: argVal2 });
        expect(result.options).toEqual({
            begin: OPTION_PRESENT_NO_ARG,
            opt: OPTION_PRESENT_NO_ARG,
            optwitharg: "1",
            c: [OPTION_PRESENT_NO_ARG, OPTION_PRESENT_NO_ARG],
            g: OPTION_PRESENT_NO_ARG,
            f: OPTION_PRESENT_NO_ARG,
            arg: "5"
        });
    }

    @TestCase
    public async itParsesOptionalArgumentsAndStopsParsingOptionsAfterTerminator({ expect }: TestContext) {
        const argumentParser = new ArgumentParser(this.application);
        const args = ["--verbose", "--", "-literal"];
        const argv = ["test", ...args];
        const context = new LegacyContext(
            this.application,
            createMessage(this.client),
            argv[0],
            argv.join(" "),
            argv,
            args
        );

        const optionSchema = {
            verbose: {}
        } satisfies Record<string, OptionDefinition>;

        const result = await argumentParser.parse(context, {
            overloads: [
                {
                    definitions: [
                        {
                            name: "value",
                            type: StringArgument
                        },
                        {
                            name: "optional",
                            type: StringArgument,
                            isOptional: true
                        }
                    ],
                    options: optionSchema,
                    optionsPlainMap: argumentParser.createPlainOptionMap(optionSchema)
                }
            ]
        });

        expect(result.errors).toBeUndefined();
        expect(result.args).toEqual({ value: "-literal", optional: null });
        expect(result.options).toEqual({ verbose: expect.any(String) });
    }

    @TestCase
    public async itPreservesMultipleOptionValuesUnderTheirCanonicalName({ expect }: TestContext) {
        const argumentParser = new ArgumentParser(this.application);
        const args = ["-t", "first", "--tag=second", "value"];
        const argv = ["test", ...args];
        const context = new LegacyContext(
            this.application,
            createMessage(this.client),
            argv[0],
            argv.join(" "),
            argv,
            args
        );

        const optionSchema = {
            tag: { short: "t", argument: "required", multiple: true }
        } satisfies Record<string, OptionDefinition>;

        const result = await argumentParser.parse(context, {
            overloads: [
                {
                    definitions: [{ name: "value", type: StringArgument }],
                    options: optionSchema,
                    optionsPlainMap: argumentParser.createPlainOptionMap(optionSchema)
                }
            ]
        });

        expect(result.errors).toBeUndefined();
        expect(result.args).toEqual({ value: "value" });
        expect(result.options).toEqual({ tag: ["first", "second"] });
    }

    @TestCase
    public async itParsesOptionsWithoutArgumentDefinitions({ expect }: TestContext) {
        const argumentParser = new ArgumentParser(this.application);
        const args = ["-t", "first", "--tag=second"];
        const argv = ["test", ...args];
        const context = new LegacyContext(
            this.application,
            createMessage(this.client),
            argv[0],
            argv.join(" "),
            argv,
            args
        );

        const optionSchema = {
            tag: { short: "t", argument: "required", multiple: true }
        } satisfies Record<string, OptionDefinition>;

        const result = await argumentParser.parse(context, {
            overloads: [
                {
                    definitions: [],
                    options: optionSchema,
                    optionsPlainMap: argumentParser.createPlainOptionMap(optionSchema)
                }
            ]
        });

        expect(result.errors).toBeUndefined();
        expect(result.args).toEqual({});
        expect(result.options).toEqual({ tag: ["first", "second"] });
    }

    @TestCase
    public async itUsesTheNextOverloadWhenTheFirstOneCannotParse({ expect }: TestContext) {
        const argumentParser = new ArgumentParser(this.application);
        const args = ["not-an-integer"];
        const argv = ["test", ...args];
        const context = new LegacyContext(
            this.application,
            createMessage(this.client),
            argv[0],
            argv.join(" "),
            argv,
            args
        );

        const result = await argumentParser.parse(context, {
            overloads: [
                {
                    definitions: [{ name: "value", type: IntegerArgument }],
                    optionsPlainMap: {}
                },
                {
                    definitions: [{ name: "value", type: StringArgument }],
                    optionsPlainMap: {}
                }
            ]
        });

        expect(result.errors).toBeUndefined();
        expect(result.args).toEqual({ value: "not-an-integer" });
    }

    @TestCase
    public async itRejectsAnInvalidOptionEvenWhenLaterTokensWouldParseSuccessfully({ expect }: TestContext) {
        const argumentParser = new ArgumentParser(this.application);
        const args = ["--totally-bogus", "value"];
        const argv = ["test", ...args];
        const context = new LegacyContext(
            this.application,
            createMessage(this.client),
            argv[0],
            argv.join(" "),
            argv,
            args
        );

        const optionSchema = {
            known: {}
        } satisfies Record<string, OptionDefinition>;

        const result = await argumentParser.parse(context, {
            overloads: [
                {
                    definitions: [{ name: "value", type: StringArgument }],
                    options: optionSchema,
                    optionsPlainMap: argumentParser.createPlainOptionMap(optionSchema)
                }
            ]
        });

        expect(result.errors).toBeDefined();
        expect(result.errors?.[0]).toContain("Invalid option '--totally-bogus'");
    }

    @TestCase
    public async itRejectsAnInvalidOptionWhenItIsTheLastToken({ expect }: TestContext) {
        const argumentParser = new ArgumentParser(this.application);
        const args = ["value", "--totally-bogus"];
        const argv = ["test", ...args];
        const context = new LegacyContext(
            this.application,
            createMessage(this.client),
            argv[0],
            argv.join(" "),
            argv,
            args
        );

        const optionSchema = {
            known: {}
        } satisfies Record<string, OptionDefinition>;

        const result = await argumentParser.parse(context, {
            overloads: [
                {
                    definitions: [{ name: "value", type: StringArgument }],
                    options: optionSchema,
                    optionsPlainMap: argumentParser.createPlainOptionMap(optionSchema)
                }
            ]
        });

        expect(result.errors).toBeDefined();
        expect(result.errors?.[0]).toContain("Invalid option '--totally-bogus'");
    }

    @TestCase
    public async itReportsMissingRequiredOptionArgumentEvenWhenLaterTokensCouldFillPositionals({
        expect
    }: TestContext) {
        const argumentParser = new ArgumentParser(this.application);
        const args = ["--optwitharg", "--", "value"];
        const argv = ["test", ...args];
        const context = new LegacyContext(
            this.application,
            createMessage(this.client),
            argv[0],
            argv.join(" "),
            argv,
            args
        );

        const optionSchema = {
            optwitharg: {
                argument: "required"
            }
        } satisfies Record<string, OptionDefinition>;

        const result = await argumentParser.parse(context, {
            overloads: [
                {
                    definitions: [{ name: "value", type: StringArgument }],
                    options: optionSchema,
                    optionsPlainMap: argumentParser.createPlainOptionMap(optionSchema)
                }
            ]
        });

        expect(result.errors).toBeDefined();
        expect(result.errors?.[0]).toContain("Option '--optwitharg' requires an argument");
    }

    @TestCase
    public async itReportsDuplicateSingleValueOptionEvenWhenParsingLaterSucceeds({ expect }: TestContext) {
        const argumentParser = new ArgumentParser(this.application);
        const args = ["--begin", "--begin", "value"];
        const argv = ["test", ...args];
        const context = new LegacyContext(
            this.application,
            createMessage(this.client),
            argv[0],
            argv.join(" "),
            argv,
            args
        );

        const optionSchema = {
            begin: {}
        } satisfies Record<string, OptionDefinition>;

        const result = await argumentParser.parse(context, {
            overloads: [
                {
                    definitions: [{ name: "value", type: StringArgument }],
                    options: optionSchema,
                    optionsPlainMap: argumentParser.createPlainOptionMap(optionSchema)
                }
            ]
        });

        expect(result.errors).toBeDefined();
        expect(result.errors?.[0]).toContain("Cannot accept option '--begin' multiple times");
    }

    @TestCase
    public async itCorrectlyHandlesRestArgumentsWithDashDash({ expect }: TestContext) {
        const argumentParser = new ArgumentParser(this.application);
        const args = ["--notify", "--duration=7d", "3878384854874848", "--", "Lorem", "Ipsum", "Dolor", "Sit", "Amet."];
        const argv = ["ban", ...args];
        const context = new LegacyContext(
            this.application,
            createMessage(this.client),
            argv[0],
            argv.join(" "),
            argv,
            args
        );

        const optionSchema = {
            notify: {},
            duration: {
                argument: "required"
            }
        } satisfies Record<string, OptionDefinition>;

        const result = await argumentParser.parse(context, {
            overloads: [
                {
                    definitions: [
                        { name: "member", type: StringArgument },
                        { name: "reason", type: RestStringArgument, isOptional: true }
                    ],
                    options: optionSchema,
                    optionsPlainMap: argumentParser.createPlainOptionMap(optionSchema)
                }
            ]
        });

        console.log(result.args);

        expect(result.errors).toBeUndefined();
        expect(result.args).toEqual({
            member: "3878384854874848",
            reason: "-- Lorem Ipsum Dolor Sit Amet."
        });
        expect(result.options).toEqual({
            notify: OPTION_PRESENT_NO_ARG,
            duration: "7d"
        });
    }
}

export default ArgumentParserTest;
