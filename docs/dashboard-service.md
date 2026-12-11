# Run Hermes Workspace as a user service

Hermes Workspace can run without keeping a terminal open. The helper below installs a **user-level** service, not a system-wide root service.

## Prerequisites

```bash
pnpm install
pnpm build
cp .env.example .env # if you have not configured it yet
```

Set at least the same environment you use for `pnpm start`, for example:

```bash
export HERMES_API_URL=http://127.0.0.1:8642
export HERMES_DASHBOARD_URL=http://127.0.0.1:9119
export HERMES_API_TOKEN=...
```

### Gateway Webapp

Run `hermes webapp --status` to find the Gateway Webapp listener. If it serves the dashboard APIs, point `HERMES_DASHBOARD_URL` at that listener. A same-host Webapp commonly listens at `http://127.0.0.1:9120`. Keep `HERMES_API_URL` pointed at the API server (commonly `http://127.0.0.1:8642`) and configure `HERMES_API_TOKEN` for that server.

On macOS/Linux, set `HERMES_DASHBOARD_TOKEN_FILE` to the absolute path of an owner-only regular file containing a credential provisioned on the Agent. For the private loopback Webapp credential, Agent's `HERMES_WEBAPP_LOCAL_API_TOKEN_FILE` and Workspace's `HERMES_DASHBOARD_TOKEN_FILE` can point to the same `0600` file. A missing, unreadable, or malformed file leaves protected dashboard calls unauthorized. Workspace reads it once at startup, so restart Workspace after rotating it. To supply the credential from an existing secret manager instead, set `HERMES_DASHBOARD_TOKEN` in Workspace's server environment and leave the file setting unset.

Workspace checks an authenticated sessions request before marking the dashboard available. Use the normal Workspace sign-in, then check connection status, sessions, skills, config, and profiles. Verify the browser Webapp and any desktop clients too before retiring a separate `:9119` service. Electron only starts the legacy dashboard when no dashboard URL is configured.

An authenticated `GET /api/profiles/read` returns HTTP 404 if the profile is absent. In a split-host deployment, a failed dashboard lookup returns HTTP 500. Check the dashboard URL and credential when a profile that should be available remotely returns 500.

The ControlSuite-compatible `GET /api/session-history` returns HTTP 404 when the Gateway or dashboard reports that the session is missing. The main `GET /api/history` route returns an empty history for an absent session.

The Workspace Kanban API requires a session when password protection is enabled. Board and task requests use the configured dashboard URL, follow the same credential policy as other dashboard APIs, and reject redirects. Board reads have a 10-second deadline. A timed-out read returns HTTP 504.

If a capability refresh fails temporarily, Workspace retains the selected dashboard board. Changing the dashboard or receiving a confirmed missing board endpoint can change the selected backend.

After an Agent or Workspace upgrade, use `GET /api/healthcheck` for process liveness. It returns `200` and `{"ok":true}` without signing in. After signing in, check `/api/gateway-status` and open Sessions, Skills, and Settings to verify the protected dashboard APIs. Workspace unit tests use mocked network requests and leave the production `.env` unloaded.

For a legacy standalone dashboard, leave both dashboard token settings unset. Workspace uses the temporary credential the standalone dashboard embeds in its root HTML. A loopback Kanban plugin that accepts requests without a credential remains supported.

## Install

```bash
chmod +x scripts/install-dashboard-service.sh
scripts/install-dashboard-service.sh
```

Defaults:

- `HOST=127.0.0.1`
- `PORT=3000`
- `NODE_ENV=production`
- command: `pnpm start`

Override them inline if needed:

```bash
PORT=3123 HOST=127.0.0.1 scripts/install-dashboard-service.sh
```

## macOS launchd

The installer writes:

```text
~/Library/LaunchAgents/com.hermes.workspace.plist
```

Useful commands:

```bash
launchctl print gui/$(id -u)/com.hermes.workspace
launchctl kickstart -k gui/$(id -u)/com.hermes.workspace
tail -f logs/hermes-workspace.out.log logs/hermes-workspace.err.log
```

### Optional log rotation for a custom LaunchAgent

Direct Node remains the standard for deployments that already manage their logs. If your Hermes Agent checkout includes `hermes_cli/stderr_timestamp.py` with `--rotate` and `--stdout-log`, a custom launchd service can use the wrapper to timestamp and rotate both Node output streams. Put each argument below in its own `ProgramArguments` string and substitute absolute paths.

```bash
/absolute/hermes-agent/.hermes/bin/hermes --run-module hermes_cli.stderr_timestamp \
  --rotate \
  --error-log /absolute/workspace/logs/workspace.error.log \
  --stdout-log /absolute/workspace/logs/workspace.log \
  -- /absolute/node/bin/node --env-file=/absolute/workspace/.env /absolute/workspace/server-entry.js
```

Set launchd's `StandardErrorPath` to a separate file such as `/absolute/workspace/logs/workspace.bootstrap.error.log`. Leave `StandardOutPath` unset, send it to `/dev/null`, or give it a separate bootstrap path. The wrapper owns both child logs. Its bootstrap diagnostics use launchd's stderr and sit outside the wrapper's retention policy.

Each child log has one current file and at most three previous generations (`.1`, `.2`, `.3`). Under a POSIX file lock, the wrapper rolls a nonempty log before the next timestamped line would take it past **5 MiB**, then writes the entire line. A single oversized line can therefore produce a generation larger than 5 MiB. An existing oversized file rotates on its next write. If a rotating log fails to write, the wrapper reports the first error for that stream to bootstrap stderr and keeps draining the child. After stderr reaches EOF and Node exits, the wrapper waits up to five more seconds for the stdout pump before returning Node's status.

## Linux systemd user service

The installer writes:

```text
~/.config/systemd/user/hermes-workspace.service
```

Useful commands:

```bash
systemctl --user status hermes-workspace
journalctl --user -u hermes-workspace -f
systemctl --user restart hermes-workspace
```

If you need the service after logout on Linux, enable lingering once:

```bash
loginctl enable-linger "$USER"
```

## Uninstall

```bash
scripts/install-dashboard-service.sh uninstall
```

## Security note

Do not bind to `0.0.0.0` unless `HERMES_PASSWORD` and your reverse-proxy/auth setup are configured. Workspace exposes files, terminals, and agent controls, so loopback is the safe default.

The Vite development server also defaults to `127.0.0.1`. To opt in to remote development, supply an explicit `--host` and list the intended custom hostnames in `CLAUDE_ALLOWED_HOSTS`. Put a network access boundary in front of any remote development listener.

HermesWorld uses same-browser multiplayer by default. Configure `VITE_PLAYGROUND_WS_URL` and `VITE_PLAYGROUND_STATS_URL` before building only if you want a cross-device hub.
