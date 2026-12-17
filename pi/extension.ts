import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

const runner = fileURLToPath(new URL("./run.sh", import.meta.url));

function onlyTarget(server: string): string {
	const dir = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
	const config = JSON.parse(readFileSync(join(dir, `${server}-mcp`, "config.json"), "utf8"));
	const targets = server === "telegram"
		? config.allowed_chats ?? []
		: [...(config.users ?? []), ...(config.channels ?? [])];
	if (targets.length !== 1 || !targets[0].id) throw new Error(`Specify a ${server} destination.`);
	return String(targets[0].id);
}

function preview(server: string, input: Record<string, unknown>) {
	if (input.reply_to !== undefined && (!Number.isSafeInteger(input.reply_to) || Number(input.reply_to) <= 0)) {
		throw new Error("A Telegram reply needs a positive message ID.");
	}
	const key = server === "telegram" ? "chat" : "target";
	if (!input[key]) {
		if (input.reply_to !== undefined) throw new Error("A Telegram reply needs an explicit chat.");
		input[key] = onlyTarget(server);
	}

	const sizes: number[] = [];
	function attachment(path: unknown) {
		if (typeof path !== "string" || !isAbsolute(path)) throw new Error("Use an absolute attachment path.");
		const real = realpathSync(path);
		const file = statSync(real);
		if (!file.isFile()) throw new Error("An attachment must be a file.");
		sizes.push(file.size);
		return real;
	}
	if (input.path !== undefined) input.path = attachment(input.path);
	if (Array.isArray(input.images)) input.images = input.images.map(attachment);
	return JSON.stringify(sizes.length ? { ...input, attachment_bytes: sizes } : input, null, 2);
}

export default function (pi: ExtensionAPI) {
	pi.registerMcpServer("discord", {
		command: "/bin/sh", args: [runner, "discord"],
		description: "Read, send, edit, and react to messages in allowed Discord channels and DMs.",
	});
	pi.registerMcpServer("telegram", {
		command: "/bin/sh", args: [runner, "telegram"],
		description: "Read, post, and react to Telegram messages and transfer files through your bot.",
		// The tool_call hook replaces the server's MCP elicitation dialog for documents.
		env: { TELEGRAM_MCP_CLIENT_CONFIRMS: "1" },
	});
	if (process.platform === "darwin") {
		pi.registerMcpServer("whatsapp", {
			command: "/bin/sh", args: [runner, "whatsapp"],
			description: "Read allowed WhatsApp chats and attachments. Ask the user to run /whatsapp-allow for a new chat.",
			toolExposure: { allow_chat: "hidden" },
		});
		pi.registerCommand("whatsapp-allow", {
			description: "Choose a WhatsApp chat to allow permanently. Optional: filter by name or ID.",
			async handler(args, ctx) {
				if (!ctx.hasUI) return;
				const list = await pi.exec("/bin/sh", [runner, "whatsapp", "allow", "chat"]);
				if (list.code !== 0) return ctx.ui.notify(list.stderr, "error");
				const query = args.trim().toLowerCase();
				const chatId = /\((?:group|direct), ([^,()\s]+)\)$/;
				const choices = list.stdout.split("\n").map(line => line.trim())
					.filter(line => chatId.test(line) && line.toLowerCase().includes(query));
				if (!choices.length) return ctx.ui.notify("No matching WhatsApp chats.", "info");
				const choice = await ctx.ui.select("Choose a WhatsApp chat", choices);
				const id = choice?.match(chatId)?.[1];
				if (!choice || !id || !await ctx.ui.confirm("Always allow access to this WhatsApp chat?", choice)) return;
				const result = await pi.exec("/bin/sh", [runner, "whatsapp", "allow", "chat", id]);
				if (result.code !== 0) return ctx.ui.notify(result.stderr, "error");
				ctx.ui.notify(result.stdout.trim(), "info");
			},
		});
	}

	pi.on("tool_call", async (event, ctx) => {
		const match = /^mcp__(discord|telegram)__(.+)$/.exec(event.toolName);
		if (!match) return;
		const [, server, action] = match;
		if (action === "read_messages" || action === "get_attachment") return;
		if (!ctx.hasUI) return { block: true, reason: `${server} writes require interactive approval.` };
		try {
			const details = preview(server, event.input as Record<string, unknown>);
			if (await ctx.ui.confirm(`Allow ${server} ${action}?`, details)) return;
			return { block: true, reason: `User declined ${server} ${action}.` };
		} catch (error) {
			return { block: true, reason: String(error) };
		}
	});
}
