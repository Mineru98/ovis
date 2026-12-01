import { afterEach, describe, expect, it, mock } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RELAY_TOO_LARGE, useTerminalSends, type TerminalSendsDeps } from "./useTerminalSends.ts";
import { nativeTransport, setTransport } from "./transport.ts";
import type { SubmitDelivery, SubmitResult } from "./ws.ts";

it.each([
  ["immediate", "sent", false, 1],
  ["queue", "sent", false, 0],
  ["hold", "sent", false, 0],
  ["immediate", "offline", false, 0],
  ["immediate", "sent", true, 0],
  ["immediate", "refused", false, 0],
] as const)("only interrupts a pending Stop on a dispatched immediate submission (%s, %s, held=%s)", async (
  delivery: SubmitDelivery, outcome: "sent" | "offline" | "refused", held: boolean, expected: number,
) => {
  const onImmediateSubmit = mock(() => {});
  const submit = mock((...args: Parameters<NonNullable<TerminalSendsDeps["socketRef"]["current"]>["submit"]>): Promise<SubmitResult> | null =>
    outcome === "offline" ? null : Promise.resolve().then(() => {
      if (outcome === "refused") return { ok: false, code: "agent_only_unsupported", message: "Nothing was sent" };
      args[12]?.();
      return { ok: false, code: "agent_blocked", message: "The agent still has work" };
    }));
  const pane = `stop-test-${delivery}`;
  const f = () => {};
  const deps = {
    machineId: "local",
    onChatSuggestion: f,
    onImmediateSubmit,
    paneRef: { current: pane },
    draftHeldForRef: { current: held ? pane : null },
    heldRef: { current: false },
    pendingEpochRef: { current: 1 },
    pendingSubmissionsRef: { current: new Set() },
    redrawGreeting: f,
    releaseRef: { current: f },
    secretRef: { current: null },
    sessionRef: { current: { epoch: 1 } },
    setChatSent: f,
    setChatUnsent: f,
    socketRef: { current: { submit } },
    submitRetention: null,
    termRef: { current: { modes: { bracketedPasteMode: false }, scrollToBottom: f } },
  } as unknown as TerminalSendsDeps;
  let send!: ReturnType<typeof useTerminalSends>["submitComposerMessage"];
  function Probe() {
    send = useTerminalSends(deps).submitComposerMessage;
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  const result = send("Follow up", delivery);
  expect(onImmediateSubmit).not.toHaveBeenCalled();
  await result;
  expect(onImmediateSubmit).toHaveBeenCalledTimes(expected);
  expect(submit).toHaveBeenCalledTimes(held ? 0 : 1);
});

describe("a message too large for the relay (#5)", () => {
  // 200,000 Korean characters: 600,000 bytes in UTF-8, twice in one submit frame, past the relay's 1 MiB
  const long = "가".repeat(200_000);
  const setup = (agent: string | null) => {
    const submit = mock((..._args: Parameters<NonNullable<TerminalSendsDeps["socketRef"]["current"]>["submit"]>): Promise<SubmitResult> | null => Promise.resolve({ ok: true }));
    const upload = mock(async (_pane: string, _file: Blob) => "/work/.ovis/message.txt");
    const onSentAsFile = mock(() => {});
    const f = () => {};
    const deps = {
      agent, machineId: "local", onChatSuggestion: f, onImmediateSubmit: f, onSentAsFile,
      paneRef: { current: "relay-pane" }, draftHeldForRef: { current: null }, heldRef: { current: false },
      pendingEpochRef: { current: 1 }, pendingSubmissionsRef: { current: new Set() }, redrawGreeting: f, releaseRef: { current: f },
      secretRef: { current: null }, sessionRef: { current: { epoch: 1 } }, setChatSent: f, setChatUnsent: f, setChatRefresh: f,
      socketRef: { current: { submit } }, submitRetention: null, uploadFileRef: { current: upload },
      termRef: { current: { modes: { bracketedPasteMode: true }, scrollToBottom: f } },
    } as unknown as TerminalSendsDeps;
    let send!: ReturnType<typeof useTerminalSends>["submitComposerMessage"];
    function Probe() {
      send = useTerminalSends(deps).submitComposerMessage;
      return null;
    }
    renderToStaticMarkup(createElement(Probe));
    return { send, submit, upload, onSentAsFile, deps };
  };
  const relay = (kind: "relay" | "native") => setTransport({ ...nativeTransport, kind });
  afterEach(() => setTransport(nativeTransport));

  it("stores it as a text file next to the pane and sends the agent its path, to an agent alone", async () => {
    relay("relay");
    const { send, submit, upload, onSentAsFile } = setup("claude");
    expect(await send(long, "queue")).toEqual({ ok: true });
    expect(upload).toHaveBeenCalledTimes(1);
    const [pane, file] = upload.mock.calls[0]!;
    expect(pane).toBe("relay-pane");
    expect(file).toBeInstanceOf(File);
    expect((file as File).name).toMatch(/^message-.*\.txt$/);
    expect(await (file as File).text()).toBe(long);
    expect(submit).toHaveBeenCalledTimes(1);
    const args = submit.mock.calls[0]!;
    expect(args[1]).toBe("@/work/.ovis/message.txt");
    expect(args[4]).toBe("queue");
    expect(args[9], "agent only: a shell would run the path").toBe(true);
    expect(onSentAsFile).toHaveBeenCalledTimes(1);
  });

  it("refuses it for a pane with no agent, storing and typing nothing", async () => {
    relay("relay");
    const { send, submit, upload } = setup(null);
    expect(await send(long)).toEqual(RELAY_TOO_LARGE);
    expect(upload).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });

  it("keeps the draft when the file cannot be stored, sending nothing", async () => {
    relay("relay");
    const { send, submit, upload } = setup("claude");
    upload.mockImplementation(async () => { throw new Error("disk full"); });
    expect(await send(long)).toEqual({ ok: false, code: "upload_failed", message: "disk full" });
    expect(submit).not.toHaveBeenCalled();
  });

  it("sends nothing when the page moved to another pane while the file went up", async () => {
    relay("relay");
    const { send, submit, upload, deps } = setup("claude");
    upload.mockImplementation(async () => { (deps.paneRef as { current: string }).current = "other-pane"; return "/work/.ovis/message.txt"; });
    expect(await send(long)).toMatchObject({ ok: false, code: "not_transmitted" });
    expect(submit).not.toHaveBeenCalled();
  });

  it("sends nothing when the connection restarted while the file went up", async () => {
    relay("relay");
    const { send, submit, upload, deps } = setup("claude");
    upload.mockImplementation(async () => { (deps.sessionRef.current as { epoch: number }).epoch += 1; return "/work/.ovis/message.txt"; });
    expect(await send(long)).toMatchObject({ ok: false, code: "not_transmitted" });
    expect(submit).not.toHaveBeenCalled();
  });

  it("sends it whole where the frame fits: a direct connection, or English over the relay", async () => {
    relay("native");
    const direct = setup("claude");
    await direct.send(long);
    expect(direct.upload).not.toHaveBeenCalled();
    expect(direct.submit.mock.calls[0]![1]).toBe(long);
    relay("relay");
    const english = setup("claude");
    const text = "x".repeat(200_000);
    await english.send(text);
    expect(english.upload).not.toHaveBeenCalled();
    expect(english.submit.mock.calls[0]![1]).toBe(text);
  });
});
