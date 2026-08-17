// Host half of the minimax-quota-button Cordis dynamic plugin (v3).
// Spawns `mmx quota show --output json` and exposes the result over the
// dynamic host-call RPC channel (`harness.handle('quota-show', ...)`).
//
// This file is loaded as the `code.host` body of `cordis_define` and runs
// inside the dsh-cordis-host-runner VM sandbox. Do not edit it; edit the
// plugin itself in the parent project (`/Users/mac/Desktop/dsh工作区/...`)
// and re-define via `cordis_define`.
return {
  inject: ['subprocess', 'sandboxPolicy'],
  apply(ctx) {
    harness.handle('quota-show', async (args) => {
      const proc = ctx.subprocess.spawn({
        argv: ['mmx', 'quota', 'show', '--output', 'json', '--quiet'],
        cwd: ctx.sandboxPolicy.workspaceRoot,
        stdio: {
          stdin: 'ignore',
          stdout: 'pipe',
          stderr: 'pipe',
        },
        graceMs: 15000,
      });

      let stdout = '';
      let stderr = '';
      if (proc.stdout) {
        proc.stdout.setEncoding('utf8');
        proc.stdout.on('data', (chunk) => { stdout += chunk; });
      }
      if (proc.stderr) {
        proc.stderr.setEncoding('utf8');
        proc.stderr.on('data', (chunk) => { stderr += chunk; });
      }

      let outcome;
      try {
        outcome = await proc.done;
      } catch (e) {
        return {
          ok: false,
          error: 'mmx quota show failed to start: ' + (e && e.message ? e.message : String(e)),
        };
      }

      const exitCode = outcome && typeof outcome.exitCode === 'number' ? outcome.exitCode : null;
      if (exitCode !== 0) {
        return {
          ok: false,
          error: 'mmx quota show exited with code ' + exitCode + (stderr ? ': ' + stderr.trim() : ''),
          exitCode,
        };
      }

      let parsed = null;
      try {
        parsed = JSON.parse(stdout);
      } catch (e) {
        return {
          ok: false,
          error: 'Failed to parse mmx quota output: ' + (e && e.message ? e.message : String(e)),
          raw: stdout,
        };
      }

      const remains = parsed && Array.isArray(parsed.model_remains) ? parsed.model_remains : [];
      const items = remains.map((row) => ({
        modelName: typeof row.model_name === 'string' ? row.model_name : 'unknown',
        hourPercent: typeof row.current_interval_remaining_percent === 'number'
          ? row.current_interval_remaining_percent : 0,
        weekPercent: typeof row.current_weekly_remaining_percent === 'number'
          ? row.current_weekly_remaining_percent : 0,
        hourRemainsMs: typeof row.remains_time === 'number' ? row.remains_time : 0,
        weekRemainsMs: typeof row.weekly_remains_time === 'number' ? row.weekly_remains_time : 0,
        hourStatus: typeof row.current_interval_status === 'number' ? row.current_interval_status : 0,
        weekStatus: typeof row.current_weekly_status === 'number' ? row.current_weekly_status : 0,
        // v4: 透传绝对重置时刻给客户端显示
        hourEndTime: typeof row.end_time === 'number' ? row.end_time : 0,
        weekEndTime: typeof row.weekly_end_time === 'number' ? row.weekly_end_time : 0,
      }));

      return {
        ok: true,
        items,
        baseResp: parsed && parsed.base_resp ? parsed.base_resp : null,
      };
    });
  },
};