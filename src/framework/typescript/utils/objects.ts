/* eslint-disable @typescript-eslint/unbound-method */
/*
 * This file is part of SudoBot.
 *
 * Copyright (C) 2021, 2022, 2023, 2024 OSN Developers.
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

import assert from "assert";

export function omit<T extends object, K extends keyof T>(obj: T, keys: K[]): Omit<T, K> {
    const shallowCopy = { ...obj };

    for (const key of keys) {
        delete shallowCopy[key];
    }

    return shallowCopy;
}

export function pick<T extends object, K extends keyof T>(obj: T, keys: K[]): Pick<T, K> {
    const shallowCopy = {} as Pick<T, K>;

    for (const key of keys) {
        shallowCopy[key] = obj[key];
    }

    return shallowCopy;
}

export const pickCastArray = <T = never>(target: object, key: string): T[] => {
    return key in target ? [target[key as keyof typeof target]] : target[`${key}s` as keyof typeof target];
};

export const unset = (object: Record<PropertyKey, object> | unknown[], accessor: string) => {
    assert(accessor, "Accessor must be provided");

    const accessors = accessor.split(".");
    const lastAccessor = accessors.pop()!;
    let current: unknown = object;

    for (const access of accessors) {
        if (current instanceof Object) {
            if (!/\[\d+\]$/.test(access)) {
                current = current[access as keyof typeof current];
            } else {
                const array = current[
                    access.slice(0, access.indexOf("[")) as keyof typeof current
                ] as unknown as Array<unknown>;

                if (!Array.isArray(array)) {
                    throw new Error(`Cannot access index ${access} of non-array value`);
                }

                const index = parseInt(access.match(/\d+/)![0]);

                if (Number.isNaN(index)) {
                    throw new Error(`Invalid index ${index}`);
                }

                current = array[index];
            }
        } else {
            throw new Error(`Cannot access property ${access} of non-object value`);
        }
    }

    if (current instanceof Object) {
        if (!/\[\d+\]$/.test(lastAccessor)) {
            delete current[lastAccessor as keyof typeof current];
        } else {
            const array = current[
                lastAccessor.slice(0, lastAccessor.indexOf("[")) as keyof typeof current
            ] as unknown as Array<unknown>;

            if (!Array.isArray(array)) {
                throw new Error(`Cannot access index ${lastAccessor} of non-array value`);
            }

            const index = parseInt(lastAccessor.match(/\d+/)![0]);

            if (Number.isNaN(index)) {
                throw new Error(`Invalid index ${index}`);
            }

            array.splice(index, 1);
        }
    } else {
        throw new Error(`Cannot access property ${lastAccessor} of non-object value`);
    }
};
