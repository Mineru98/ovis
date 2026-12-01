import { describe, expect, it } from "bun:test";

import { CUSTOM_COMMAND_LABEL_MAX, CUSTOM_COMMAND_MAX, CUSTOM_COMMANDS_MAX, customCommandId, customCommandKind, rebaseCustomCommands, sanitizeCustomCommands, usableCustomCommands } from "./custom-commands.ts";

describe("custom commands", () => {
  it("round-trips an id through the picker's value, and reads no other value as one", () => {
    expect(customCommandId(customCommandKind("a1-b2"))).toBe("a1-b2");
    for (const kind of ["", "claude", "custom:", "custom:A", "custom:a b", "custom:../x", "xcustom:a"]) expect(customCommandId(kind)).toBeNull();
  });

  it("keeps the shape and drops what is no entry", () => {
    expect(sanitizeCustomCommands("x")).toEqual([]);
    expect(sanitizeCustomCommands([
      { id: "a", label: "A", command: "claude" },
      { id: "a", label: "again", command: "codex" },
      { id: "B!", label: "bad id", command: "x" },
      { id: "c", label: 1, command: "x" },
      null,
      "text",
      { id: "d", label: "", command: "" },
    ])).toEqual([{ id: "a", label: "A", command: "claude" }, { id: "d", label: "", command: "" }]);
  });

  it("cuts a long name, drops a command line over the limit instead of running it cut, and clamps the count", () => {
    const [long, ...rest] = sanitizeCustomCommands([
      { id: "a", label: "x".repeat(CUSTOM_COMMAND_LABEL_MAX + 5), command: "y".repeat(CUSTOM_COMMAND_MAX) },
      { id: "b", label: "B", command: "y".repeat(CUSTOM_COMMAND_MAX + 1) },
    ]);
    expect(long!.label).toHaveLength(CUSTOM_COMMAND_LABEL_MAX);
    expect(long!.command).toHaveLength(CUSTOM_COMMAND_MAX);
    expect(rest).toEqual([]);
    const many = Array.from({ length: CUSTOM_COMMANDS_MAX + 4 }, (_, at) => ({ id: `c${at}`, label: "l", command: "c" }));
    expect(sanitizeCustomCommands(many)).toHaveLength(CUSTOM_COMMANDS_MAX);
  });

  it("lays another device's list under the edits made here, by id", () => {
    const entry = (id: string, label = id.toUpperCase()) => ({ id, label, command: `${id} --go` });
    const reference = [entry("a"), entry("b")];
    // added here stays, deleted here stays deleted, edited here keeps this device's text, the rest is the other device's
    expect(rebaseCustomCommands(reference, [entry("a", "A2"), entry("c")], [entry("a"), entry("b"), entry("d")]))
      .toEqual([entry("a", "A2"), entry("d"), entry("c")]);
    // nothing edited here: the other device's list as it is, in its order
    expect(rebaseCustomCommands(reference, reference, [entry("b"), entry("a", "A9")])).toEqual([entry("b"), entry("a", "A9")]);
    // the other device deleted what this one only left alone
    expect(rebaseCustomCommands(reference, reference, [entry("b")])).toEqual([entry("b")]);
  });

  it("offers and runs only a named command on one line", () => {
    expect(usableCustomCommands([
      { id: "ok", label: "Mine", command: "FOO=1 claude --bar" },
      { id: "noname", label: "  ", command: "claude" },
      { id: "nocmd", label: "Empty", command: "  " },
      { id: "twolines", label: "Two", command: "claude\nrm -rf ~" },
      { id: "tab", label: "Tab", command: "claude\t--x" },
    ]).map((entry) => entry.id)).toEqual(["ok"]);
  });
});
