import assert from "node:assert/strict";
import { realpathSync, statSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import extension from "./extension.ts";

function load(exec) {
	const servers = {}, commands = {}, hooks = {};
	extension({
		registerMcpServer: (name, config) => servers[name] = config,
		registerCommand: (name, command) => commands[name] = command,
		on: (event, handler) => hooks[event] = handler,
		exec,
	});
	return { servers, commands, call: hooks.tool_call };
}

test("registers both bots and WhatsApp on macOS only", () => {
	const { servers, commands } = load();
	assert.ok(servers.discord);
	assert.equal(servers.telegram.env.TELEGRAM_MCP_CLIENT_CONFIRMS, "1");
	assert.equal(!!servers.whatsapp, process.platform === "darwin");
	assert.equal(!!commands["whatsapp-allow"], process.platform === "darwin");
	if (servers.whatsapp) assert.equal(servers.whatsapp.toolExposure.allow_chat, "hidden");
});

test("reads need no UI; writes require explicit approval even via codemode", async () => {
	const { call } = load();
	for (const toolName of ["mcp__discord__read_messages", "mcp__telegram__read_messages", "mcp__telegram__get_attachment"]) {
		assert.equal(await call({ toolName }, { hasUI: false }), undefined);
	}
	for (const tool of ["discord__send_message", "discord__edit_message", "discord__react_to_message",
		"telegram__send_message", "telegram__send_document", "telegram__react_to_message"]) {
		const input = tool.startsWith("discord") ? { target: "#news" } : { chat: "@news" };
		const event = { toolName: `mcp__${tool}`, input, parentToolCallId: "codemode" };
		assert.equal((await call(event, { hasUI: false })).block, true);
		assert.equal((await call(event, { hasUI: true, ui: { confirm: async () => false } })).block, true);
		assert.equal(await call(event, { hasUI: true, ui: { confirm: async () => true } }), undefined);
	}
});

test("file prompts show the resolved path, size, recipient and caption", async () => {
	const path = fileURLToPath(import.meta.url);
	const input = { chat: "@news", path, caption: "hello" };
	let preview;
	const ui = { confirm: async (_, body) => { preview = JSON.parse(body); return true; } };
	const { call } = load();
	const event = { toolName: "mcp__telegram__send_document", input };
	assert.equal(await call(event, { hasUI: true, ui }), undefined);
	assert.equal(input.path, realpathSync(path));
	assert.deepEqual(preview, { ...input, attachment_bytes: [statSync(path).size] });
	input.path = "relative.txt";
	assert.equal((await call(event, { hasUI: true, ui })).block, true);
});

test("WhatsApp grants only the selected ID after confirmation", { skip: process.platform !== "darwin" }, async () => {
	const calls = [];
	const { commands } = load(async (_, args) => {
		calls.push(args.slice(1));
		return { code: 0, stdout: "  Alice (direct, 1@s.whatsapp.net)\n  Bob (direct, 2@s.whatsapp.net)\n" };
	});
	const ui = { select: async (_, choices) => choices[0], confirm: async () => false, notify() {} };
	const { handler } = commands["whatsapp-allow"];
	await handler("bob", { hasUI: true, ui });
	assert.deepEqual(calls, [["whatsapp", "allow", "chat"]]);
	ui.confirm = async () => true;
	await handler("bob", { hasUI: true, ui });
	assert.deepEqual(calls.at(-1), ["whatsapp", "allow", "chat", "2@s.whatsapp.net"]);
});
