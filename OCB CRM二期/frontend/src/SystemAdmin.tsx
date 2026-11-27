import { FormEvent, useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Database,
  KeyRound,
  LogOut,
  RefreshCw,
  Server,
  Shield,
  Sparkles
} from "lucide-react";
import { api, User } from "./api";
import { Spinner, TagChip } from "./components";
import "./system-admin.css";

type AISettings = {
  mode: "fallback" | "remote";
  baseUrl: string;
  model: string;
  timeoutMs: number;
  hasApiKey: boolean;
  apiKeyMasked: string;
  updatedAt: string;
};

type Health = Awaited<ReturnType<typeof api.adminHealth>>;

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function SystemAdminPage({
  user,
  onLogout,
  onBack
}: {
  user: User;
  onLogout: () => void;
  onBack: () => void;
}) {
  const [settings, setSettings] = useState<AISettings | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [connectionResult, setConnectionResult] = useState("");
  const [connectionError, setConnectionError] = useState("");

  const load = async () => {
    setLoading(true);
    setConnectionError("");
    try {
      const [settingsResult, healthResult] = await Promise.all([
        api.aiSettings(),
        api.adminHealth()
      ]);
      setSettings(settingsResult.settings as AISettings);
      setHealth(healthResult);
    } catch (error) {
      setConnectionError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user.role === "admin") load();
    else setLoading(false);
  }, [user.role]);

  if (user.role !== "admin") {
    return (
      <div className="sysadmin-denied">
        <Shield size={34} />
        <h1>需要管理员权限</h1>
        <p>系统配置只对管理员账号开放。</p>
        <button className="btn" onClick={onBack}><ArrowLeft size={15} />返回业务系统</button>
      </div>
    );
  }
  if (loading) return <div className="sysadmin-loading"><Spinner label="正在读取系统配置" /></div>;
  if (!settings) {
    return (
      <div className="sysadmin-loading">
        <strong>配置读取失败</strong>
        <p>{connectionError}</p>
        <button className="btn" onClick={load}>重试</button>
      </div>
    );
  }

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (settings.mode === "remote" && (!settings.baseUrl.trim() || !settings.model.trim())) {
      setConnectionError("远程模式必须填写 BASE URL 和模型名称");
      return;
    }
    setSaving(true);
    setConnectionError("");
    try {
      const result = await api.saveAISettings({
        mode: settings.mode,
        baseUrl: settings.baseUrl,
        apiKey: apiKey || undefined,
        model: settings.model,
        timeoutMs: settings.timeoutMs
      });
      setSettings(result.settings as AISettings);
      setApiKey("");
      setConnectionResult("模型摘要配置已保存。");
      await load();
    } catch (error) {
      setConnectionError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const clearKey = async () => {
    if (!window.confirm("确认清除服务端 API Key？")) return;
    try {
      const result = await api.saveAISettings({ clearApiKey: true });
      setSettings(result.settings as AISettings);
      setConnectionResult("API Key 已清除。");
    } catch (error) {
      setConnectionError(errorMessage(error));
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setConnectionResult("");
    setConnectionError("");
    try {
      const result = await api.testAI();
      setConnectionResult(`${result.message}${result.sample ? `\n模型样例：${result.sample}` : ""}`);
      await load();
    } catch (error) {
      setConnectionError(errorMessage(error));
    } finally {
      setTesting(false);
    }
  };

  const scrollToSection = (sectionId: string) => {
    const target = document.getElementById(sectionId);
    const main = document.querySelector<HTMLElement>(".sysadmin-main");
    if (!target || !main) return;
    const top =
      target.getBoundingClientRect().top -
      main.getBoundingClientRect().top +
      main.scrollTop -
      14;
    main.scrollTo({ top: Math.max(0, top), behavior: "auto" });
  };

  return (
    <div className="sysadmin-shell">
      <header className="sysadmin-topbar">
        <div className="sysadmin-brand"><span className="brand-mark">YJ</span><span>海外市场资讯平台 <b>/</b> 系统管理后台</span></div>
        <div className="sysadmin-top-actions">
          <button className="btn sysadmin-back" onClick={onBack}><ArrowLeft size={15} />返回业务系统</button>
          <span className="sysadmin-user"><span className="avatar">系</span><span><b>{user.display_name}</b><small>超级管理员</small></span></span>
          <button className="sysadmin-logout" onClick={onLogout} title="退出"><LogOut size={17} /></button>
        </div>
      </header>
      <aside className="sysadmin-nav">
        <span className="sysadmin-nav-kicker">CONTROL PLANE</span>
        <button type="button" onClick={() => scrollToSection("model")}><KeyRound size={16} /><span>模型配置</span></button>
        <button type="button" onClick={() => scrollToSection("runtime")}><Server size={16} /><span>运行状态</span></button>
        <div className="sysadmin-nav-foot"><i className="ok" /><span>资讯服务可用</span></div>
      </aside>
      <main className="sysadmin-main">
        <section className="sysadmin-hero">
          <div>
            <span className="page-kicker">System configuration</span>
            <h1>内部资料摘要模型配置</h1>
            <p>模型仅用于内部文件上传后的标题、概述和自动摘要生成，不提供对话助手或资讯问答入口。</p>
          </div>
          <div className={`sysadmin-mode ${settings.mode}`}>
            <span>{settings.mode === "remote" ? "远程模型" : "基础摘要"}</span>
            <strong>{settings.mode === "remote" ? settings.model || "未填写模型" : "本地降级"}</strong>
            <small>{settings.mode === "remote" ? "用于文件摘要" : "不调用外部模型"}</small>
          </div>
        </section>

        {connectionError && <div className="sysadmin-notice error">{connectionError}</div>}
        {connectionResult && <pre className="sysadmin-notice success">{connectionResult}</pre>}

        <section className="sysadmin-panel" id="model">
          <header>
            <div><KeyRound size={18} /><span><strong>模型连接配置</strong><small>API Key 仅存服务端，浏览器只显示掩码</small></span></div>
            <TagChip name={settings.hasApiKey ? `密钥 ${settings.apiKeyMasked}` : "未配置密钥"} tone={settings.hasApiKey ? "teal" : "amber"} />
          </header>
          <form onSubmit={save}>
            <div className="sysadmin-mode-picker">
              <button type="button" className={settings.mode === "remote" ? "active" : ""} onClick={() => setSettings({ ...settings, mode: "remote" })}>
                <Sparkles size={20} /><span><b>远程模型</b><small>用于内部文件标题与概述生成</small></span><Check size={16} />
              </button>
              <button type="button" className={settings.mode === "fallback" ? "active" : ""} onClick={() => setSettings({ ...settings, mode: "fallback" })}>
                <Database size={20} /><span><b>基础摘要</b><small>不调用模型，提取正文首段作为概述</small></span><Check size={16} />
              </button>
            </div>
            <div className="sysadmin-form-grid">
              <label className="full">BASE URL<input value={settings.baseUrl} onChange={(event) => setSettings({ ...settings, baseUrl: event.target.value })} placeholder="https://api.example.com/v1" autoComplete="url" /><small>平台会自动补全对话接口路径。</small></label>
              <label>API KEY<div className="sysadmin-input-action"><input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={settings.hasApiKey ? `已配置 ${settings.apiKeyMasked}，留空保持不变` : "sk-..."} autoComplete="new-password" />{settings.hasApiKey && <button type="button" onClick={clearKey}>清除</button>}</div></label>
              <label>模型名称<input value={settings.model} onChange={(event) => setSettings({ ...settings, model: event.target.value })} placeholder="gpt-4.1 / qwen-max / deepseek-chat" /></label>
              <label>请求超时 · 毫秒<input type="number" min={1000} max={120000} value={settings.timeoutMs} onChange={(event) => setSettings({ ...settings, timeoutMs: Number(event.target.value) })} /></label>
            </div>
            <footer><span>最后保存：{settings.updatedAt?.replace("T", " ").slice(0, 19) || "-"}</span><div><button className="btn" type="button" onClick={testConnection} disabled={testing}><RefreshCw size={15} />{testing ? "测试中" : "测试模型连接"}</button><button className="btn primary" type="submit" disabled={saving}><Check size={15} />{saving ? "保存中" : "保存配置"}</button></div></footer>
          </form>
        </section>

        <section className="sysadmin-panel" id="runtime">
          <header><div><Server size={18} /><span><strong>运行状态</strong><small>本地业务服务与摘要配置</small></span></div></header>
          <div className="sysadmin-status-list">
            <div><span>业务服务</span><b className="ok">正常</b></div>
            <div><span>市场资讯</span><b className="ok">{String(health?.service.newsCount ?? "-")} 条</b></div>
            <div><span>日报数据</span><b className="ok">{String(health?.service.reportCount ?? "-")} 份</b></div>
            <div><span>摘要模式</span><b>{settings.mode === "remote" ? "远程模型" : "本地基础摘要"}</b></div>
          </div>
        </section>
      </main>
    </div>
  );
}
