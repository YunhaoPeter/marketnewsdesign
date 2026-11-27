import { FormEvent, useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  FileArchive,
  FileText,
  Home,
  List,
  LogOut,
  Menu,
  Search,
  Settings,
  SlidersHorizontal,
  Star,
  X
} from "lucide-react";
import { api, ApiError, User } from "./api";
import { EmptyState, Spinner, TagChip } from "./components";
import {
  AdminPage,
  DailyPage,
  FavoritesPage,
  HomePage,
  InternalDocumentViewer,
  InternalPage,
  NewsPage,
  TagsPage
} from "./pages";
import { SystemAdminPage } from "./SystemAdmin";

const VIEWS = [
  { id: "home", label: "市场资讯", icon: Home },
  { id: "news", label: "资讯清单", icon: Search },
  { id: "favorites", label: "我的收藏", icon: Star },
  { id: "internal", label: "内部资讯", icon: FileArchive },
  { id: "daily", label: "市场动态日报", icon: FileText },
  { id: "admin", label: "资讯管理", icon: List, admin: true },
  { id: "tags", label: "标签规则", icon: SlidersHorizontal, admin: true },
  { id: "settings", label: "系统管理", icon: Settings, admin: true }
];

function viewFromHash() {
  const value = window.location.hash.replace(/^#/, "");
  return VIEWS.some((item) => item.id === value) ? value : "home";
}

export function App() {
  const systemAdminPath = ["/system-admin", "/admin", "/system"].includes(window.location.pathname);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [view, setView] = useState(viewFromHash);
  const [detailId, setDetailId] = useState("");
  const [internalDetailId, setInternalDetailId] = useState("");
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    api.me()
      .then((result) => setUser(result.user))
      .catch(() => setUser(null))
      .finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const navigate = (next: string) => {
    if (next === "settings") {
      window.location.assign("/system-admin");
      return;
    }
    window.location.hash = next;
    setView(next);
    setNavOpen(false);
  };

  const logout = async () => {
    await api.logout().catch(() => undefined);
    setUser(null);
  };

  if (authLoading) {
    return <div className="boot-screen"><span className="brand-mark large">YJ</span><Spinner label="正在连接平台服务" /></div>;
  }
  if (!user) return <LoginScreen onLogin={setUser} adminMode={systemAdminPath} />;
  if (systemAdminPath) {
    return (
      <SystemAdminPage
        user={user}
        onLogout={logout}
        onBack={() => window.location.assign("/")}
      />
    );
  }

  const common = {
    user,
    onOpenNews: setDetailId,
    onNavigate: navigate
  };
  const requestedView = VIEWS.find((item) => item.id === view);
  const resolvedView = requestedView?.admin && user.role !== "admin" ? "home" : view;
  const active = VIEWS.find((item) => item.id === resolvedView) || VIEWS[0];
  const page = (() => {
    switch (resolvedView) {
      case "news": return <NewsPage {...common} />;
      case "favorites": return <FavoritesPage {...common} />;
      case "internal": return <InternalPage {...common} />;
      case "admin": return <AdminPage {...common} />;
      case "tags": return <TagsPage {...common} />;
      case "daily": return <DailyPage {...common} />;
      case "settings": return <div className="page"><EmptyState title="系统后台已独立" description="模型、API Key 与运行配置请进入独立系统后台。" action={<button className="btn primary" onClick={() => window.location.assign("/system-admin")}>进入系统后台</button>} /></div>;
      default: return <HomePage {...common} />;
    }
  })();

  return (
    <div className="app-shell">
      <header className="appbar">
        <button className="mobile-nav-button" onClick={() => setNavOpen(!navOpen)} aria-label="打开导航">
          <Menu size={19} />
        </button>
        <div className="app-brand"><span className="brand-mark">YJ</span><span>Dynamics 365 <b>/</b> 市场情报 Demo</span></div>
        <div className="global-search"><Search size={15} /><span>搜索资讯、企业、政策</span><kbd>⌘ K</kbd></div>
        <div className="appbar-actions">
          <span className="service-status"><i />本地服务</span>
          {user.role === "admin" && <button className="system-admin-shortcut" onClick={() => window.location.assign("/system-admin")}><Settings size={15} /><span>系统后台</span></button>}
          <div className="profile"><span className="avatar">{user.display_name.slice(0, 1)}</span><span><b>{user.display_name}</b><small>{user.role === "admin" ? "管理员" : "市场研究员"}</small></span><button title="退出登录" onClick={logout}><LogOut size={16} /></button></div>
        </div>
      </header>
      <aside className={`sidebar ${navOpen ? "open" : ""}`}>
        <div className="workspace-name"><span>远见</span><small>海外市场研究</small></div>
        <nav>
          <label>工作区</label>
          {VIEWS.filter((item) => !item.admin || user.role === "admin").map((item) => {
            const Icon = item.icon;
            return <button key={item.id} className={resolvedView === item.id ? "active" : ""} onClick={() => navigate(item.id)}><Icon size={17} /><span>{item.label}</span></button>;
          })}
        </nav>
        <div className="sidebar-foot"><span className="service-status"><i />资讯服务已就绪</span><small>内部演示环境</small></div>
      </aside>
      <main className="main-content">{page}</main>
      {detailId && (
        <NewsDetail
          id={detailId}
          onClose={() => setDetailId("")}
          onOpenNews={setDetailId}
        />
      )}
      {internalDetailId && (
        <InternalDocumentViewer
          id={internalDetailId}
          user={user}
          onClose={() => setInternalDetailId("")}
          onSaved={() => undefined}
        />
      )}
    </div>
  );
}

function LoginScreen({
  onLogin,
  adminMode = false
}: {
  onLogin: (user: User) => void;
  adminMode?: boolean;
}) {
  const [username, setUsername] = useState(adminMode ? "admin" : "analyst");
  const [password, setPassword] = useState(adminMode ? "admin123" : "demo123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await api.login(username, password);
      onLogin(result.user);
      window.location.hash = "home";
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="login-page">
      <section className="login-brand-panel">
        <div className="login-brand"><span className="brand-mark large">YJ</span><span>远见 · 海外市场研究</span></div>
        <div className="login-copy"><span className="page-kicker">Market intelligence workspace</span><h1>从市场资讯，到清晰的区域洞察。</h1><p>区域资讯、分析看板、内部资料和日报统一沉淀，关键信息可回到原始来源核对。</p></div>
        <div className="login-features"><span><i>01</i>资讯统一管理</span><span><i>02</i>智能资讯检索</span><span><i>03</i>引用可回查</span></div>
      </section>
      <section className="login-form-panel">
        <form onSubmit={submit}>
          <div className="page-kicker">{adminMode ? "System administration" : "Sign in"}</div><h2>{adminMode ? "登录系统管理后台" : "登录市场资讯平台"}</h2><p>{adminMode ? "使用管理员账号配置大模型、API Key 与资讯助手。" : "账号、会话和角色均在平台侧校验。"}</p>
          {error && <div className="form-error">{error}</div>}
          <label>用户名<input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" /></label>
          <label>密码<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>
          <button className="btn primary login-submit" type="submit" disabled={loading}>{loading ? "登录中" : "登录"}<ChevronRight size={16} /></button>
          <div className="demo-accounts"><strong>演示账号</strong><button type="button" onClick={() => { setUsername("analyst"); setPassword("demo123"); }}>analyst / demo123</button><button type="button" onClick={() => { setUsername("admin"); setPassword("admin123"); }}>admin / admin123</button></div>
          {!adminMode && <button className="login-admin-entry" type="button" onClick={() => window.location.assign("/system-admin")}><Settings size={15} />进入系统管理后台<ChevronRight size={15} /></button>}
          {adminMode && <button className="login-admin-entry" type="button" onClick={() => window.location.assign("/")}><ArrowLeft size={15} />返回业务系统</button>}
        </form>
      </section>
    </div>
  );
}

function NewsDetail({
  id,
  onClose,
  onOpenNews
}: {
  id: string;
  onClose: () => void;
  onOpenNews: (id: string) => void;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.newsDetail>> | null>(null);
  const [error, setError] = useState("");
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  useEffect(() => {
    setData(null);
    api.newsDetail(id).then(setData).catch((err) => setError(err.message));
  }, [id]);
  const toggleFavorite = async () => {
    if (!data || favoriteBusy) return;
    setFavoriteBusy(true);
    try {
      if (data.news.isFavorite) await api.unfavoriteNews(data.news.id);
      else await api.favoriteNews(data.news.id);
      setData({ ...data, news: { ...data.news, isFavorite: !data.news.isFavorite } });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "收藏操作失败");
    } finally {
      setFavoriteBusy(false);
    }
  };
  return (
    <div className="modal-layer" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal detail-modal">
        <button className="icon-button detail-close" onClick={onClose}><X size={18} /></button>
        {error ? <EmptyState title="资讯不可读取" description={error} /> : !data ? <Spinner /> : (
          <>
            <header className="detail-head">
              <div className="meta-line"><code>{data.news.id}</code><TagChip name={data.news.region} /><TagChip name={data.news.policy} tone="amber" /></div>
              <h1>{data.news.title}</h1>
              <p className="original-title">{data.news.original_title}</p>
              <div className="detail-meta"><span>{data.news.source}</span><span>原文 {data.news.published_at.replace("T", " ").slice(0, 16)}</span><span>接收 {data.news.received_at?.replace("T", " ").slice(0, 16)}</span></div>
            </header>
            <div className="detail-body">
              <div className="ai-summary"><strong>资讯概述</strong><p>{data.news.summary}</p></div>
              <div className="tag-cloud">{data.news.tags.map((tag) => <TagChip key={tag.id} name={tag.name} />)}</div>
              <article>{data.news.body || data.news.summary}</article>
              <div className="related-block"><h3>相关资讯</h3><div className="related-list">{data.related.map((item) => <button key={item.id} onClick={() => onOpenNews(item.id)}><strong>{item.title}</strong><span>{item.region} · {item.published_at.slice(0, 10)}</span></button>)}</div></div>
            </div>
            <footer className="detail-footer"><span className="toolbar-note">内容仅供研究参考，事实以原文为准</span><div><button className={`btn ${data.news.isFavorite ? "favorite-active" : ""}`} disabled={favoriteBusy} onClick={toggleFavorite}><Star size={15} fill={data.news.isFavorite ? "currentColor" : "none"} />{data.news.isFavorite ? "已收藏" : "收藏"}</button><button className="btn primary" onClick={() => window.alert("Demo 未接外部原文站点")}><ExternalLink size={15} />阅读原文</button></div></footer>
          </>
        )}
      </section>
    </div>
  );
}
