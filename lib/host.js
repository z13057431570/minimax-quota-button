// Host-side Loader entry for minimax-quota-button (v3).
// Registers one HTTP endpoint at `/api/minimax/quota` that runs
// `mmx quota show --output json --quiet` via the subprocess Service
// and returns the parsed JSON payload. The browser client plugin fetches
// this endpoint instead of using the Cordis dynamic RPC channel.
//
// This file is loaded by the DSH Loader as a regular host plugin (no
// VM sandbox, no harness.handle), so it has full access to ctx.subprocess
// and ctx.webServer. Restart-safe: lives on disk, no per-session state.
import { Buffer } from "node:buffer";

const QUOTA_PATH = "/api/minimax/quota";
const QUOTA_COMMAND = "mmx quota show --output json --quiet";
const QUOTA_TIMEOUT_MS = 15000;

function jsonResponse(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(body);
}

function textResponse(res, status, text) {
  res.statusCode = status;
  res.setHeader("content-type", "text/plain; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(text);
}

async function runQuota(ctx) {
  const workspaceRoot =
    ctx.sandboxPolicy && typeof ctx.sandboxPolicy.workspaceRoot === "string"
      ? ctx.sandboxPolicy.workspaceRoot
      : process.cwd();

  let proc;
  try {
    proc = ctx.subprocess.spawn({
      argv: ["mmx", "quota", "show", "--output", "json", "--quiet"],
      cwd: workspaceRoot,
      stdio: {
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      },
      graceMs: QUOTA_TIMEOUT_MS,
    });
  } catch (e) {
    return {
      ok: false,
      error: "spawn failed: " + (e && e.message ? e.message : String(e)),
    };
  }

  let stdout = "";
  let stderr = "";
  if (proc.stdout) {
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk) => { stdout += chunk; });
  }
  if (proc.stderr) {
    proc.stderr.setEncoding("utf8");
    proc.stderr.on("data", (chunk) => { stderr += chunk; });
  }

  let outcome;
  try {
    outcome = await proc.done;
  } catch (e) {
    return {
      ok: false,
      error: "mmx quota show did not complete: " + (e && e.message ? e.message : String(e)),
    };
  }

  const exitCode = outcome && typeof outcome.exitCode === "number" ? outcome.exitCode : null;
  if (exitCode !== 0) {
    return {
      ok: false,
      error: "mmx quota show exited with code " + exitCode + (stderr ? ": " + stderr.trim() : ""),
      exitCode,
    };
  }

  let parsed = null;
  try {
    parsed = JSON.parse(stdout);
  } catch (e) {
    return {
      ok: false,
      error: "Failed to parse mmx quota output: " + (e && e.message ? e.message : String(e)),
      raw: stdout,
    };
  }

  const remains = parsed && Array.isArray(parsed.model_remains) ? parsed.model_remains : [];
  const items = remains.map((row) => ({
    modelName: typeof row.model_name === "string" ? row.model_name : "unknown",
    hourPercent: typeof row.current_interval_remaining_percent === "number"
      ? row.current_interval_remaining_percent : 0,
    weekPercent: typeof row.current_weekly_remaining_percent === "number"
      ? row.current_weekly_remaining_percent : 0,
    hourRemainsMs: typeof row.remains_time === "number" ? row.remains_time : 0,
    weekRemainsMs: typeof row.weekly_remains_time === "number" ? row.weekly_remains_time : 0,
    hourStatus: typeof row.current_interval_status === "number" ? row.current_interval_status : 0,
    weekStatus: typeof row.current_weekly_status === "number" ? row.current_weekly_status : 0,
    // v4: 透传绝对重置时刻 (end_time / weekly_end_time, 单位 ms) 给客户端显示。
    // 之前用 remains_time (流逝时长) 显示成"X 小时后重置"是错的（数字越大离重置越远），
    // 正确做法是用 end_time 直接告诉用户"几点几分重置"，不会随打开时间漂移。
    hourEndTime: typeof row.end_time === "number" ? row.end_time : 0,
    weekEndTime: typeof row.weekly_end_time === "number" ? row.weekly_end_time : 0,
  }));

  return {
    ok: true,
    items,
    baseResp: parsed && parsed.base_resp ? parsed.base_resp : null,
  };
}

export default {
  name: "minimax-quota-button-host",
  inject: ["subprocess", "sandboxPolicy", "webServer"],
  apply(ctx) {
    const dispose = ctx.webServer.register({
      method: "GET",
      path: QUOTA_PATH,
      handler: async (req, res) => {
        try {
          const payload = await runQuota(ctx);
          if (payload.ok) return jsonResponse(res, 200, payload);
          return jsonResponse(res, 502, payload);
        } catch (e) {
          textResponse(res, 500, "minimax-quota: " + (e && e.message ? e.message : String(e)));
        }
      },
    });

    ctx.effect(() => () => dispose(), "minimax-quota-button-host dispose");

    ctx.logger?.("minimax-quota-button-host")?.info(
      "registered %s (mmx quota endpoint)", QUOTA_PATH,
    );
  },
};