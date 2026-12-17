# claude-plugins

Use these MCP servers as separate Claude Code plugins or as one Pi package.

- [Discord](https://github.com/lwlee2608/discord-mcp): send, read, edit, and react to messages through your bot.
- [Telegram](https://github.com/lwlee2608/telegram-mcp): post, read, react, and transfer files through your bot.
- [WhatsApp](https://github.com/lwlee2608/whatsapp-mcp): read chats and attachments from the Mac app.

## Pi

```sh
pi install git:github.com/lwlee2608/claude-plugins
```

Start Pi or run `/reload`, then check `/mcp`. The shell command `pi mcp list` does not load extensions.
Remove duplicate Pi packages or manual MCP entries for these servers first. Keep your Claude plugins.

The package uses Pi's built-in MCP support (tested with Pi 1.10.0). It supports macOS and Linux on
arm64 and amd64. It skips WhatsApp on Linux. On first use, it downloads the release binaries with
`curl`. It checks each binary against the SHA-256 hashes in [pi/releases.txt](pi/releases.txt).

The servers reuse the same bot tokens, allowed chats, and binary cache as the Claude plugins.
Do not use two clients to fetch Telegram updates at the same time.

Pi asks before each Discord or Telegram send, edit, upload, or reaction. Without a UI, Pi blocks
these actions. Reads and attachment downloads need no prompt.

For WhatsApp, grant Full Disk Access to the terminal that runs Pi, then restart the terminal.
Use `/whatsapp-allow` or `/whatsapp-allow <name>` to select a chat. Approval persists across clients
and sessions. To revoke access, remove the chat from `~/.config/whatsapp-mcp/config.json`.

### First bot setup

Skip this if the bots already work in Claude Code. Otherwise follow the bot instructions in the
linked repositories. From a checkout of this repository, run the commands for the bots you need:

```sh
sh pi/run.sh telegram setup --no-register
sh pi/run.sh discord setup --no-register
sh pi/run.sh discord allow channel '#general'
```

## Claude Code

```
/plugin marketplace add lwlee2608/claude-plugins
/plugin install whatsapp-mcp@lwlee2608
/plugin install telegram-mcp@lwlee2608
/plugin install discord-mcp@lwlee2608
```
