// Client-side entry for minimax-quota-button. Mounts an "额度" button in
// the chat input left slot and a floating popover above it that fetches
// quota usage from the host's `/api/minimax/quota` HTTP endpoint.
//
// Plain DSH client plugin: shipped as a normal npm package and loaded by
// the DSH client module system on every `dsh web` boot — no Cordis
// dynamic plugin required, restart-safe by design.
window.__ModuleLoader__.load({
  id: "minimax-quota-button",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;

    const QUOTA_BUTTON_ID = "minimax-quota-button";
    const QUOTA_POPOVER_ID = "minimax-quota-popover";
    const QUOTA_ENDPOINT = "/api/minimax/quota";

    const state = {
      open: false,
      items: [],
      loading: false,
      error: null,
      fetchedAt: 0,
    };

    const listeners = new Set();

    function emit() {
      for (const listener of listeners) {
        try { listener(); } catch (e) { /* swallow */ }
      }
    }

    function setState(patch) {
      Object.assign(state, patch);
      emit();
    }

    function formatRemainingMs(ms) {
      if (!ms || ms <= 0) return "—";
      const totalSeconds = Math.floor(ms / 1000);
      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      if (hours >= 1) return hours + "h " + minutes + "m";
      if (minutes >= 1) return minutes + "m";
      return totalSeconds + "s";
    }

    // v4: 绝对重置时刻格式。
    // - 距今 > 24h → 显示 "X月X日 HH:MM 重置"（周限额居多）
    // - 距今 ≤ 24h → 显示 "今天 HH:MM 重置"（5h 限额居多）
    // - 已经过去 → "—"
    // 不做实时倒计时,只在点开浮层时拉一次。
    function formatResetTime(endMs) {
      const end = Number(endMs);
      if (!Number.isFinite(end) || end <= 0) return "—";
      const now = Date.now();
      if (end <= now) return "已";
      const d = new Date(end);
      const pad2 = (n) => (n < 10 ? "0" + n : "" + n);
      const hh = pad2(d.getHours());
      const mm = pad2(d.getMinutes());
      const sameDay =
        d.getFullYear() === new Date(now).getFullYear() &&
        d.getMonth() === new Date(now).getMonth() &&
        d.getDate() === new Date(now).getDate();
      if (sameDay) return "今天 " + hh + ":" + mm + " 重置";
      return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + hh + ":" + mm + " 重置";
    }

    function modelDisplayName(name) {
      if (name === "general") return "通用额度";
      if (name === "video") return "视频额度";
      if (name === "speech") return "语音额度";
      if (name === "image") return "图片额度";
      if (name === "music") return "音乐额度";
      return name;
    }

    function clampPercent(p) {
      const n = Number(p);
      if (!Number.isFinite(n)) return 0;
      return Math.max(0, Math.min(100, n));
    }

    // "已用完" 判定 (v3):
    //   1. 剩余 % ≤ 0  或  剩余时间 ≤ 0
    //   2. 或者 status !== 1 (status=1 视为"完全正常可用", 其他都视为"额度不可用")
    //   3. 兜底: 数据全部缺失 → 用完
    function isExhausted(remainPercent, remainMs, status) {
      const pct = Number(remainPercent);
      const ms = Number(remainMs);
      const st = Number(status);
      if (!Number.isFinite(pct) && !Number.isFinite(ms)) return true;
      if (Number.isFinite(pct) && pct <= 0) return true;
      if (Number.isFinite(ms) && ms <= 0) return true;
      if (Number.isFinite(st) && st !== 1) return true;
      return false;
    }

    async function fetchQuota() {
      setState({ loading: true, error: null });
      try {
        const res = await fetch(QUOTA_ENDPOINT, {
          method: "GET",
          credentials: "same-origin",
          headers: { accept: "application/json" },
        });
        const text = await res.text();
        let parsed = null;
        try { parsed = JSON.parse(text); } catch (e) { /* fall through */ }

        if (!res.ok) {
          const msg = parsed && parsed.error ? parsed.error : (text || ("HTTP " + res.status));
          setState({ loading: false, error: msg });
          return;
        }
        if (!parsed || parsed.ok !== true) {
          setState({
            loading: false,
            error: parsed && parsed.error ? parsed.error : "未知错误",
          });
          return;
        }
        setState({
          loading: false,
          items: Array.isArray(parsed.items) ? parsed.items : [],
          error: null,
          fetchedAt: Date.now(),
        });
      } catch (e) {
        setState({
          loading: false,
          error: (e && e.message) ? e.message : String(e),
        });
      }
    }

    exports.apply = function apply(ctx) {
      const slots = ctx.get("slots");
      if (slots === undefined) return;

      // 普通 client 包没有动态插件专属的 ctx.styles 服务（那是 cordis 动态插件的 API），
      // 改用原生 <style> 标签注入同样的样式，页面生命周期内有效、幂等。
      if (typeof document !== "undefined" && !document.getElementById("minimax-quota-styles")) {
        const __style = document.createElement("style");
        __style.id = "minimax-quota-styles";
        __style.textContent = [
        ".minimax-quota-button {",
        "  display: inline-flex;",
        "  align-items: center;",
        "  gap: 6px;",
        "  height: 28px;",
        "  padding: 0 10px;",
        "  border-radius: 8px;",
        "  border: 1px solid rgba(127,127,127,0.25);",
        "  background: rgba(127,127,127,0.08);",
        "  color: inherit;",
        "  font-size: 12px;",
        "  font-weight: 500;",
        "  cursor: pointer;",
        "  user-select: none;",
        "  transition: background 0.15s, border-color 0.15s;",
        "}",
        ".minimax-quota-button:hover { background: rgba(127,127,127,0.16); }",
        ".minimax-quota-button.is-open {",
        "  background: rgba(127,127,127,0.16);",
        "  border-color: #3b82f6;",
        "}",
        ".minimax-quota-button .icon {",
        "  width: 14px;",
        "  height: 14px;",
        "  display: inline-flex;",
        "  align-items: center;",
        "  justify-content: center;",
        "  font-size: 13px;",
        "  line-height: 1;",
        "}",
        ".minimax-quota-popover {",
        "  position: fixed;",
        "  z-index: 9999;",
        "  min-width: 320px;",
        "  max-width: 380px;",
        "  background: #1f1f23;",
        "  color: #fafafa;",
        "  border: 1px solid rgba(127,127,127,0.25);",
        "  border-radius: 12px;",
        "  box-shadow: 0 12px 36px rgba(0,0,0,0.45);",
        "  padding: 14px 16px;",
        "  font-size: 13px;",
        "  pointer-events: auto;",
        "}",
        ".minimax-quota-popover .header {",
        "  display: flex;",
        "  align-items: center;",
        "  justify-content: space-between;",
        "  margin-bottom: 10px;",
        "  font-weight: 600;",
        "  font-size: 13px;",
        "  gap: 8px;",
        "}",
        ".minimax-quota-popover .header .title { display: inline-flex; align-items: center; gap: 6px; }",
        ".minimax-quota-popover .refresh {",
        "  display: inline-flex;",
        "  align-items: center;",
        "  justify-content: center;",
        "  width: 24px;",
        "  height: 24px;",
        "  border-radius: 6px;",
        "  border: 1px solid transparent;",
        "  background: transparent;",
        "  color: inherit;",
        "  cursor: pointer;",
        "  transition: background 0.15s;",
        "}",
        ".minimax-quota-popover .refresh:hover { background: rgba(127,127,127,0.18); }",
        ".minimax-quota-popover .refresh.is-loading { animation: minimax-quota-spin 0.9s linear infinite; }",
        ".minimax-quota-popover .body { display: flex; flex-direction: column; gap: 12px; }",
        ".minimax-quota-popover .item {",
        "  border: 1px solid rgba(127,127,127,0.18);",
        "  border-radius: 8px;",
        "  padding: 10px 12px;",
        "  background: rgba(127,127,127,0.04);",
        "}",
        ".minimax-quota-popover .item.is-exhausted {",
        "  border-color: rgba(239,68,68,0.45);",
        "  background: rgba(239,68,68,0.06);",
        "}",
        ".minimax-quota-popover .item .label {",
        "  display: flex;",
        "  justify-content: space-between;",
        "  align-items: center;",
        "  margin-bottom: 6px;",
        "  font-weight: 600;",
        "  font-size: 12px;",
        "}",
        ".minimax-quota-popover .item .meta { font-size: 11px; opacity: 0.7; }",
        ".minimax-quota-popover .bar {",
        "  position: relative;",
        "  height: 6px;",
        "  border-radius: 3px;",
        "  background: rgba(127,127,127,0.18);",
        "  overflow: hidden;",
        "}",
        ".minimax-quota-popover .bar .fill {",
        "  position: absolute;",
        "  top: 0; left: 0; bottom: 0;",
        "  border-radius: 3px;",
        "  transition: width 0.3s ease, background 0.3s ease;",
        "}",
        ".minimax-quota-popover .empty { padding: 6px 2px; font-size: 12px; opacity: 0.7; }",
        ".minimax-quota-popover .error {",
        "  font-size: 12px;",
        "  color: #fca5a5;",
        "  padding: 4px 0;",
        "  white-space: pre-wrap;",
        "  word-break: break-word;",
        "}",
        ".minimax-quota-popover .footer {",
        "  margin-top: 10px;",
        "  font-size: 11px;",
        "  opacity: 0.55;",
        "}",
        ".minimax-quota-popover .arrow {",
        "  position: absolute;",
        "  width: 10px;",
        "  height: 10px;",
        "  background: #1f1f23;",
        "  border-right: 1px solid rgba(127,127,127,0.25);",
        "  border-bottom: 1px solid rgba(127,127,127,0.25);",
        "  transform: rotate(45deg);",
        "}",
        "@keyframes minimax-quota-spin {",
        "  from { transform: rotate(0deg); }",
        "  to { transform: rotate(360deg); }",
        "}",
        ].join("\n");
        document.head.appendChild(__style);
      }

      const ReactModule = require("react");
      // dsh 浏览器 statics 里 React 被 namespace 包装 (B6 = { default: realReact }),
      // 真实 React 在 .default 上. 兼容完整 React 和 namespace 两种形式.
      const React = (ReactModule && ReactModule.createElement) ? ReactModule : (ReactModule && ReactModule.default) ? ReactModule.default : ReactModule;
      // jsx-runtime 的 jsx() 不允许 props 为 null（React 18 dev 模式直接崩：
      // hasValidKey → hasOwnProperty.call(null)），且第三参是 key 而非 children。
      // 改用 React.createElement：null props 合法、第三参起即 children，
      // 与现有 h(...) 调用完全兼容。
      const h = React.createElement;

      function useStore() {
        const [, force] = React.useState(0);
        React.useEffect(() => {
          const listener = () => force((n) => n + 1);
          listeners.add(listener);
          return () => { listeners.delete(listener); };
        }, []);
      }

      function QuotaButton() {
        useStore();
        const onClick = () => {
          if (!state.open) {
            setState({ open: true });
            fetchQuota();
          } else {
            setState({ open: false });
          }
        };
        return h(
          "button",
          {
            type: "button",
            className: "minimax-quota-button" + (state.open ? " is-open" : ""),
            onClick: onClick,
            title: "查看 MiniMax 额度",
            "aria-label": "查看 MiniMax 额度",
          },
          h("span", { className: "icon" }, "⚡"),
          h("span", null, "额度"),
        );
      }

      function QuotaPopover() {
        useStore();
        const popoverRef = React.useRef(null);

        React.useEffect(() => {
          if (!state.open) return;
          const node = popoverRef.current;
          if (!node) return;

          function position() {
            if (!node) return;
            const button = document.querySelector(".minimax-quota-button");
            if (!button) return;
            const buttonRect = button.getBoundingClientRect();
            const popRect = node.getBoundingClientRect();
            const popWidth = popRect.width || 360;
            const popHeight = popRect.height || 100;
            const margin = 8;
            const arrowSize = 6;

            let left = buttonRect.left + buttonRect.width / 2 - popWidth / 2;
            if (left < margin) left = margin;
            if (left + popWidth > window.innerWidth - margin) {
              left = window.innerWidth - popWidth - margin;
            }
            const top = buttonRect.top - popHeight - 12 - arrowSize;
            const arrowLeft = buttonRect.left + buttonRect.width / 2 - left - arrowSize;

            node.style.left = left + "px";
            node.style.top = Math.max(margin, top) + "px";

            const arrow = node.querySelector(".minimax-quota-popover .arrow");
            if (arrow) {
              arrow.style.left = Math.max(8, Math.min(popWidth - 16, arrowLeft)) + "px";
            }
          }

          position();
          window.addEventListener("resize", position);
          window.addEventListener("scroll", position, true);
          return () => {
            window.removeEventListener("resize", position);
            window.removeEventListener("scroll", position, true);
          };
        });

        React.useEffect(() => {
          if (!state.open) return;
          const onDocClick = (ev) => {
            const target = ev.target;
            if (!(target instanceof Element)) return;
            if (target.closest(".minimax-quota-button")) return;
            if (target.closest(".minimax-quota-popover")) return;
            setState({ open: false });
          };
          const onKey = (ev) => {
            if (ev.key === "Escape") setState({ open: false });
          };
          document.addEventListener("mousedown", onDocClick, true);
          document.addEventListener("keydown", onKey, true);
          return () => {
            document.removeEventListener("mousedown", onDocClick, true);
            document.removeEventListener("keydown", onKey, true);
          };
        }, [state.open]);

        if (!state.open) return null;

        const items = state.items;
        const fetchedAt = state.fetchedAt;
        const fetchedLabel = fetchedAt
          ? new Date(fetchedAt).toLocaleTimeString()
          : "—";

        const body = state.loading
          ? h("div", { className: "empty" }, "正在加载额度...")
          : state.error
            ? h("div", { className: "error" }, state.error)
            : items.length === 0
              ? h("div", { className: "empty" }, "暂无额度数据")
              : h(
                  "div",
                  { className: "body" },
                  items.map((item, index) => {
                    const hourExhausted = isExhausted(item.hourPercent, item.hourRemainsMs, item.hourStatus);
                    const weekExhausted = isExhausted(item.weekPercent, item.weekRemainsMs, item.weekStatus);
                    const usedHour = hourExhausted ? 100 : (100 - clampPercent(item.hourPercent));
                    const usedWeek = weekExhausted ? 100 : (100 - clampPercent(item.weekPercent));
                    const colorForUsed = (u, exhausted) => {
                      if (exhausted) return "#ef4444";
                      if (u >= 80) return "#ef4444";
                      if (u >= 50) return "#f59e0b";
                      return "#22c55e";
                    };
                    // v4: 每个额度块都有自己的"重置时间"显示。
                    // - 已用完 → "已用完"
                    // - 否则 → "今天 HH:MM 重置" / "X 月 X 日 HH:MM 重置"
                    const itemExhausted = hourExhausted && weekExhausted;
                    return h(
                      "div",
                      {
                        key: (item.modelName || "model") + "-" + index,
                        className: "item" + (itemExhausted ? " is-exhausted" : ""),
                      },
                      h(
                        "div",
                        { className: "label" },
                        h("span", null, modelDisplayName(item.modelName)),
                        h(
                          "span",
                          { className: "meta" },
                          "已用 " + (itemExhausted ? "100" : Math.round((usedHour + usedWeek) / 2)) + "%",
                        ),
                      ),
                      h(
                        "div",
                        { className: "label" },
                        h("span", { className: "meta" }, "5小时已用"),
                        h("span", { className: "meta" }, usedHour + "%"),
                      ),
                      h(
                        "div",
                        { className: "bar" },
                        h("div", {
                          className: "fill",
                          style: {
                            width: usedHour + "%",
                            background: colorForUsed(usedHour, hourExhausted),
                          },
                        }),
                      ),
                      h(
                        "div",
                        { className: "meta", style: { marginTop: "6px", fontSize: "11px" } },
                        hourExhausted ? "已用完" : ("5小时额度 " + formatResetTime(item.hourEndTime)),
                      ),
                      h(
                        "div",
                        { className: "label", style: { marginTop: "8px" } },
                        h("span", { className: "meta" }, "本周已用"),
                        h("span", { className: "meta" }, usedWeek + "%"),
                      ),
                      h(
                        "div",
                        { className: "bar" },
                        h("div", {
                          className: "fill",
                          style: {
                            width: usedWeek + "%",
                            background: colorForUsed(usedWeek, weekExhausted),
                          },
                        }),
                      ),
                      h(
                        "div",
                        { className: "meta", style: { marginTop: "6px", fontSize: "11px" } },
                        weekExhausted ? "已用完" : ("周限额 " + formatResetTime(item.weekEndTime)),
                      ),
                    );
                  }),
                );

        return h(
          "div",
          { ref: popoverRef, className: "minimax-quota-popover", role: "dialog", "aria-label": "MiniMax 额度" },
          h("div", { className: "arrow" }),
          h(
            "div",
            { className: "header" },
            h(
              "span",
              { className: "title" },
              h("span", null, "⚡"),
              h("span", null, "MiniMax 额度"),
            ),
            h(
              "button",
              {
                type: "button",
                className: "refresh" + (state.loading ? " is-loading" : ""),
                onClick: fetchQuota,
                title: "刷新额度",
                "aria-label": "刷新额度",
              },
              "⟳",
            ),
          ),
          body,
          h(
            "div",
            { className: "footer" },
            "更新于 " + fetchedLabel,
          ),
        );
      }

      slots.inject("conversation.input.left", () => slots.register(
        { name: "conversation.input.left", id: QUOTA_BUTTON_ID, order: 10, label: "额度" },
        () => h(QuotaButton),
      ));

      slots.inject("shell.overlay", () => slots.register(
        { name: "shell.overlay", id: QUOTA_POPOVER_ID, order: 100, label: "MiniMax 额度" },
        () => h(QuotaPopover),
      ));
    };

    // 浏览器端 loader 只认真实存在的短名服务（sessions/slots/locale…）；
    // "@deepseek-ai/dsh-client-runtime" 是包名长服务，浏览器端无人提供，
    // 会导致该 client 条目永久 pending → web boot 失败。
    // 本插件只用到 slots，声明 ["slots"] 即可（等待 runtime 挂载 slots）。
    exports.inject = ["slots"];
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    return module.exports;
  },
});