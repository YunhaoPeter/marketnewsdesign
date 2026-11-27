import { FormEvent, Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Filter,
  Globe2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  X
} from "lucide-react";
import {
  api,
  ApiError,
  Category,
  DailyReport,
  DailyScheme,
  Facets,
  InternalDocument,
  NewsAnalytics,
  NewsItem,
  Overview,
  Tag,
  User
} from "./api";
import { EmptyState, Modal, MultiFilter, PageHeader, Spinner, TagChip } from "./components";
import { GeoMap } from "./GeoMap";

type CommonProps = {
  user: User;
  onOpenNews: (id: string) => void;
  onNavigate: (view: string) => void;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function dailyRunStatusLabel(value?: string | null) {
  if (!value) return "";
  const labels: Record<string, string> = {
    success: "生成成功",
    failed: "执行失败",
    "skipped:REPORT_EXISTS_TODAY": "当日已有日报",
    "skipped:NO_DAILY_CANDIDATES": "无候选资讯",
    "skipped:DAILY_LLM_NOT_CONFIGURED": "远程模型未配置",
    "skipped:DAILY_LLM_REQUEST_FAILED": "模型调用失败",
    "skipped:DAILY_LLM_INVALID_JSON": "模型输出格式错误",
    "skipped:DAILY_LLM_INVALID_RESULT": "模型结果校验失败"
  };
  if (labels[value]) return labels[value];
  if (value.startsWith("skipped:")) return `已跳过 · ${value.slice("skipped:".length)}`;
  return value;
}

function dateRange(days: number) {
  const end = new Date();
  end.setDate(end.getDate() + 1);
  const start = new Date();
  start.setDate(start.getDate() - days);
  return {
    dateFrom: start.toISOString().slice(0, 10),
    dateTo: end.toISOString().slice(0, 10)
  };
}

function dateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function weekRange(offsetWeeks = 0) {
  const today = new Date();
  const day = today.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() + mondayOffset + offsetWeeks * 7);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return { dateFrom: dateValue(start), dateTo: dateValue(end) };
}

function monthRange() {
  const today = new Date();
  return {
    dateFrom: dateValue(new Date(today.getFullYear(), today.getMonth(), 1)),
    dateTo: dateValue(new Date(today.getFullYear(), today.getMonth() + 1, 0))
  };
}

function newsSourceLabel(item: NewsItem) {
  if (!item.source_url) return item.source;
  try {
    const hostname = new URL(item.source_url).hostname.replace(/^www\./, "");
    return `${item.source} · ${hostname}`;
  } catch {
    return item.source;
  }
}

function PageError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="error-state">
      <strong>数据读取失败</strong>
      <p>{message}</p>
      {retry && (
        <button className="btn" onClick={retry}>
          <RefreshCw size={15} />重试
        </button>
      )}
    </div>
  );
}

export function HomePage({ user, onOpenNews, onNavigate }: CommonProps) {
  const [range, setRange] = useState("30d");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [latestReport, setLatestReport] = useState<DailyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mapMode, setMapMode] = useState<"map" | "analytics">("map");
  const [latestReaderId, setLatestReaderId] = useState("");

  const load = () => {
    setLoading(true);
    setError("");
    const days = range === "7d" ? 7 : range === "90d" ? 90 : 30;
    const { dateFrom, dateTo } = dateRange(days);
    Promise.all([api.overview(dateFrom, dateTo), api.latestPublishedReport()])
      .then(([overviewData, reportData]) => {
        setOverview(overviewData);
        setLatestReport(reportData.report);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  };

  useEffect(load, [range]);

  const drillRegion = (region: string) => {
    sessionStorage.setItem("pendingRegion", region);
    onNavigate("news");
  };

  if (loading) return <Spinner label="正在读取本地资讯统计" />;
  if (error) return <PageError message={error} retry={load} />;
  if (!overview) return null;
  const report = latestReport;
  const analyticsDays = range === "7d" ? 7 : range === "90d" ? 90 : 30;
  const analyticsRange = dateRange(analyticsDays);
  const regionCounts = Object.fromEntries(
    overview.regions.map((region) => [region.region, region.count])
  );
  return (
    <div className="page">
      <PageHeader
        kicker="Market intelligence desk"
        title={`${user.display_name}，全球市场总览`}
        description="汇聚区域资讯分布、重点排行和最新内容。"
        actions={
          <button className="btn" onClick={() => onNavigate("news")}>
            <Filter size={16} />进入资讯清单
          </button>
        }
      />
      <div className="toolbar home-toolbar">
        <div className="segmented">
          {[
            ["7d", "近 7 天"],
            ["30d", "近 30 天"],
            ["90d", "近 90 天"]
          ].map(([value, label]) => (
            <button key={value} className={range === value ? "active" : ""} onClick={() => setRange(value)}>
              {label}
            </button>
          ))}
        </div>
        <span className="toolbar-note">平台资讯数据 · 北京时间</span>
      </div>

      <section className="metrics">
        <div><span>当前时段资讯</span><strong>{overview.currentCount}</strong><small>当前可见资讯</small></div>
        <div><span>历史资讯总数</span><strong>{overview.allVisibleCount}</strong><small>不受当前时间影响</small></div>
        <div><span>覆盖区域</span><strong>{overview.regionCount}</strong><small>区域计数按业务市场</small></div>
        <div><span>热点标签</span><strong>{overview.hotTags[0]?.count ?? 0}</strong><small>{overview.hotTags[0]?.name ?? "暂无标签"}</small></div>
      </section>

      <div className="overview-grid">
        <section className="panel map-panel">
          <div className="panel-heading">
            <div>
              <strong>{mapMode === "map" ? "全球资讯分布" : "资讯分析看板"}</strong>
              <span>{mapMode === "map" ? "点击区域进入组合筛选清单" : "按板块、企业和资讯类型观察结构与趋势"}</span>
            </div>
            <div className="map-mode-switch">
              <button className={mapMode === "map" ? "active" : ""} onClick={() => setMapMode("map")}><Globe2 size={14} />全球分布</button>
              <button className={mapMode === "analytics" ? "active" : ""} onClick={() => setMapMode("analytics")}><BarChart3 size={14} />分析看板</button>
            </div>
          </div>
          {mapMode === "map" ? (
            <GeoMap regionCounts={regionCounts} onRegionClick={drillRegion} />
          ) : (
            <NewsInsightDashboard
              dateFrom={analyticsRange.dateFrom}
              dateTo={analyticsRange.dateTo}
            />
          )}
        </section>
        <article
          className="daily-spotlight"
          role={report ? "button" : undefined}
          tabIndex={report ? 0 : undefined}
          aria-label={report ? `打开最新日报：${report.title}` : undefined}
          onClick={() => report && setLatestReaderId(report.id)}
          onKeyDown={(event) => {
            if (report && (event.key === "Enter" || event.key === " ")) {
              event.preventDefault();
              setLatestReaderId(report.id);
            }
          }}
        >
          <span className="spotlight-kicker">MARKET DAILY · 本地归档</span>
          {report ? (
            <>
              <span className="spotlight-date">{report.business_date.replaceAll("-", ".")} · 第 {report.version} 版</span>
              <h2>{report.title}</h2>
              <p>{report.summary}</p>
              <div className="spotlight-actions">
                <button className="btn light" onClick={() => onNavigate("daily")}>阅读最新日报</button>
                <button className="btn subtle" onClick={(event) => { event.stopPropagation(); onNavigate("daily"); }}>查看往期</button>
              </div>
            </>
          ) : (
            <><h2>尚未生成日报</h2><p>管理员完成日报编制并发送后，归档内容会显示在这里。</p></>
          )}
        </article>
      </div>

      <div className="home-lower">
        <section className="panel">
          <div className="panel-heading">
            <div><strong>最新资讯</strong><span>当前可见的重点市场动态</span></div>
            <button className="text-button" onClick={() => onNavigate("news")}>查看全部<ChevronRight size={14} /></button>
          </div>
          <div className="latest-grid">
            {overview.latest.map((item) => (
              <button key={item.id} className="news-tile" onClick={() => onOpenNews(item.id)}>
                <span className="news-meta">{item.region} · {item.source} · {item.published_at.slice(0, 10)}</span>
                <strong>{item.title}</strong>
                <p>{item.summary}</p>
                <span className="tag-cloud">{item.tags.slice(0, 2).map((tag) => <TagChip key={tag.id} name={tag.name} />)}</span>
              </button>
            ))}
          </div>
        </section>
        <aside className="panel pulse-panel">
          <div className="panel-heading compact"><div><strong>区域资讯排行</strong><span>同数量按编码排序</span></div></div>
          <div className="rank-list">
            {overview.regions.map((region, index) => (
              <button key={region.region} onClick={() => drillRegion(region.region)}>
                <span className="rank-index">{String(index + 1).padStart(2, "0")}</span>
                <span className="rank-copy">
                  <span><b>{region.region}</b><small>{region.count}</small></span>
                  <i style={{ width: `${Math.max(10, (region.count / Math.max(1, overview.regions[0]?.count ?? 1)) * 100)}%` }} />
                </span>
                <ChevronRight size={14} />
              </button>
            ))}
          </div>
          <div className="panel-heading compact bottom"><div><strong>热点标签</strong><span>按关联资讯数</span></div></div>
          <div className="tag-cloud">
            {overview.hotTags.slice(0, 10).map((tag) => (
              <button
                key={tag.name}
                className="tag-chip teal"
                onClick={() => {
                  sessionStorage.setItem("pendingKeyword", tag.name);
                  onNavigate("news");
                }}
              >
                {tag.name}<small>{tag.count}</small>
              </button>
            ))}
          </div>
        </aside>
      </div>
      {latestReaderId && <ReportReader id={latestReaderId} onClose={() => setLatestReaderId("")} onOpenNews={onOpenNews} onChanged={load} />}
    </div>
  );
}

const ANALYTICS_TYPE_COLORS: Record<string, string> = {
  政策法规: "#3979a5",
  企业动态: "#c76550",
  产品技术: "#168b82",
  市场数据: "#d39a35"
};

function NewsInsightDashboard({
  dateFrom,
  dateTo
}: {
  dateFrom: string;
  dateTo: string;
}) {
  const [segment, setSegment] = useState("");
  const [company, setCompany] = useState("");
  const [newsType, setNewsType] = useState("");
  const [data, setData] = useState<NewsAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setLoading(true);
    setError("");
    api.newsAnalytics(dateFrom, dateTo, segment, company, newsType)
      .then(setData)
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [dateFrom, dateTo, segment, company, newsType]);

  if (loading && !data) return <div className="analytics-loading"><Spinner label="正在生成资讯分析看板" /></div>;
  if (error) return <PageError message={error} />;
  if (!data) return null;

  const trend = data.trend.slice(-14);
  const trendMax = Math.max(1, ...trend.map((item) => item.count));
  const companyMax = Math.max(1, ...data.byCompany.map((item) => item.count));
  const segmentMax = Math.max(1, ...data.bySegment.map((item) => item.count));
  const typeTotal = Math.max(1, data.byType.reduce((sum, item) => sum + item.count, 0));
  let cursor = 0;
  const typeStops = data.byType.map((item) => {
    const start = cursor;
    cursor += (item.count / typeTotal) * 100;
    return `${ANALYTICS_TYPE_COLORS[item.name] || "#8ba6ad"} ${start}% ${cursor}%`;
  });
  const matrixSegments = data.bySegment.map((item) => item.name);

  return (
    <div className="analytics-dashboard">
      <div className="analytics-filters">
        <label>板块<select value={segment} onChange={(event) => setSegment(event.target.value)}><option value="">全部板块</option>{data.facets.segments.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <label>企业<select value={company} onChange={(event) => setCompany(event.target.value)}><option value="">全部企业</option>{data.facets.companies.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <label>资讯类型<select value={newsType} onChange={(event) => setNewsType(event.target.value)}><option value="">全部类型</option>{data.facets.newsTypes.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        {(segment || company || newsType) && <button className="text-button" onClick={() => { setSegment(""); setCompany(""); setNewsType(""); }}>清空筛选</button>}
        {loading && <span className="analytics-updating"><i />更新中</span>}
      </div>

      <div className="analytics-metrics">
        <div><span>筛选资讯</span><strong>{data.total}</strong><small>当前条件命中</small></div>
        <div><span>覆盖企业</span><strong>{data.companyCount}</strong><small>企业维度</small></div>
        <div><span>覆盖板块</span><strong>{data.segmentCount}</strong><small>产品板块</small></div>
        <div><span>来源网站</span><strong>{data.sourceCount}</strong><small>独立来源</small></div>
      </div>

      <div className="analytics-grid">
        <div className="analytics-main-column">
          <section className="analytics-card analytics-trend">
            <header><div><strong>发布时间趋势</strong><span>按当前时间范围统计每日资讯量</span></div></header>
            {trend.length ? (
              <div className="analytics-trend-chart">
                {trend.map((item) => (
                  <div key={item.date}>
                    <span>{item.count}</span>
                    <i style={{ height: `${Math.max(8, item.count / trendMax * 92)}%` }} />
                    <small>{item.date.slice(5)}</small>
                  </div>
                ))}
              </div>
            ) : <EmptyState title="当前条件暂无趋势数据" />}
          </section>

          <section className="analytics-card analytics-matrix">
            <header><div><strong>板块 × 资讯类型</strong><span>观察内容结构分布</span></div></header>
            {matrixSegments.length ? (
              <div className="matrix-table" style={{ gridTemplateColumns: `120px repeat(${matrixSegments.length}, minmax(58px,1fr))` }}>
                <span className="matrix-label">资讯类型</span>
                {matrixSegments.map((name) => <span className="matrix-head" key={name}>{name}</span>)}
                {Object.entries(data.matrix).map(([type, values]) => (
                  <Fragment key={type}>
                    <span className="matrix-label"><i style={{ background: ANALYTICS_TYPE_COLORS[type] }} />{type}</span>
                    {matrixSegments.map((name) => <span key={`${type}-${name}`} className={values[name] ? "matrix-value active" : "matrix-value"}>{values[name] || 0}</span>)}
                  </Fragment>
                ))}
              </div>
            ) : <EmptyState title="当前条件暂无结构数据" />}
          </section>
        </div>

        <aside className="analytics-side-column">
          <section className="analytics-card type-composition">
            <header><div><strong>资讯类型构成</strong><span>{data.total} 条资讯</span></div></header>
            <div className="type-composition-body">
              <div className="type-donut" style={{ background: typeStops.length ? `conic-gradient(${typeStops.join(",")})` : "conic-gradient(#dce6e7 0 100%)" }}><span><strong>{data.total}</strong><small>资讯</small></span></div>
              <div className="type-legend">
                {data.byType.map((item) => (
                  <div key={item.name}><i style={{ background: ANALYTICS_TYPE_COLORS[item.name] }} /><span>{item.name}</span><strong>{item.count}</strong><small>{Math.round(item.count / typeTotal * 100)}%</small></div>
                ))}
              </div>
            </div>
          </section>

          <section className="analytics-card analytics-ranking">
            <header><div><strong>企业资讯排行</strong><span>企业维度资讯量</span></div></header>
            <div className="analytics-ranking-list">
              {data.byCompany.map((item, index) => (
                <div key={item.name}><span>{String(index + 1).padStart(2, "0")}</span><b>{item.name}</b><i><em style={{ width: `${item.count / companyMax * 100}%` }} /></i><strong>{item.count}</strong></div>
              ))}
            </div>
          </section>

          <section className="analytics-card analytics-ranking">
            <header><div><strong>板块资讯分布</strong><span>产品板块维度</span></div></header>
            <div className="analytics-ranking-list segment-ranking">
              {data.bySegment.map((item, index) => (
                <div key={item.name}><span>{String(index + 1).padStart(2, "0")}</span><b>{item.name}</b><i><em style={{ width: `${item.count / segmentMax * 100}%` }} /></i><strong>{item.count}</strong></div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

export function NewsPage({ onOpenNews }: CommonProps) {
  const [facets, setFacets] = useState<Facets | null>(null);
  const [items, setItems] = useState<NewsItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);
  const [keyword, setKeyword] = useState(sessionStorage.getItem("pendingKeyword") || "");
  const [region, setRegion] = useState<string[]>(
    sessionStorage.getItem("pendingRegion") ? [sessionStorage.getItem("pendingRegion")!] : []
  );
  const [company, setCompany] = useState<string[]>([]);
  const [policy, setPolicy] = useState<string[]>([]);
  const [tech, setTech] = useState<string[]>([]);
  const [segment, setSegment] = useState<string[]>([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState("newest");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    sessionStorage.removeItem("pendingKeyword");
    sessionStorage.removeItem("pendingRegion");
    api.facets().then((result) => setFacets(result.facets)).catch(() => undefined);
    api.favorites()
      .then((result) => setFavoriteIds(new Set(result.items.map((item) => item.id))))
      .catch(() => undefined);
  }, []);

  const load = () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      keyword,
      region: region.join(","),
      company: company.join(","),
      policy: policy.join(","),
      tech: tech.join(","),
      segment: segment.join(","),
      date_from: dateFrom,
      date_to: dateTo,
      sort,
      page: String(page),
      page_size: String(pageSize)
    });
    api.news(params)
      .then((result) => {
        setItems(result.items);
        setTotal(result.total);
        setFavoriteIds((current) => {
          const next = new Set(current);
          result.items.forEach((item) => {
            if (item.isFavorite) next.add(item.id);
          });
          return next;
        });
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  };

  useEffect(load, [keyword, region, company, policy, tech, segment, dateFrom, dateTo, sort, page]);

  const clear = () => {
    setKeyword("");
    setRegion([]);
    setCompany([]);
    setPolicy([]);
    setTech([]);
    setSegment([]);
    setDateFrom("");
    setDateTo("");
    setPage(1);
  };

  const toggleFavorite = async (item: NewsItem) => {
    const favorited = favoriteIds.has(item.id);
    try {
      if (favorited) await api.unfavoriteNews(item.id);
      else await api.favoriteNews(item.id);
      setFavoriteIds((current) => {
        const next = new Set(current);
        if (favorited) next.delete(item.id);
        else next.add(item.id);
        return next;
      });
    } catch (err) {
      alert(errorMessage(err));
    }
  };

  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="page">
      <PageHeader
        kicker="Research library"
        title="资讯清单"
        description="组合区域、企业、政策、技术、板块和关键词检索，快速定位需要持续跟踪的市场变化。"
      />
      <section className="panel filter-panel">
        <div className="filter-head">
          <div className="filter-title"><Filter size={16} />组合筛选</div>
          <button className="text-button" onClick={clear}>清空条件</button>
        </div>
        <div className="filter-grid">
          <MultiFilter label="区域" options={facets?.region as { value: string; count: number }[] || []} selected={region} onChange={(v) => { setRegion(v); setPage(1); }} />
          <MultiFilter label="企业" options={facets?.company as { value: string; count: number }[] || []} selected={company} onChange={(v) => { setCompany(v); setPage(1); }} />
          <MultiFilter label="政策法规" options={facets?.policy as { value: string; count: number }[] || []} selected={policy} onChange={(v) => { setPolicy(v); setPage(1); }} />
          <MultiFilter label="技术" options={facets?.tech as { value: string; count: number }[] || []} selected={tech} onChange={(v) => { setTech(v); setPage(1); }} />
          <MultiFilter label="板块" options={facets?.segment as { value: string; count: number }[] || []} selected={segment} onChange={(v) => { setSegment(v); setPage(1); }} />
          <select value={sort} onChange={(event) => setSort(event.target.value)} className="select-control">
            <option value="newest">最新优先</option>
            <option value="oldest">最早优先</option>
          </select>
        </div>
        <label className="search-box">
          <Search size={17} />
          <input value={keyword} onChange={(event) => { setKeyword(event.target.value); setPage(1); }} placeholder="搜索标题、概述、正文、企业或区域，例如：欧洲 关税" />
        </label>
        <div className="date-range-filter">
          <span><Calendar size={14} />发布时间</span>
          <label>从<input type="datetime-local" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} /></label>
          <label>至<input type="datetime-local" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} /></label>
          {(dateFrom || dateTo) && <button className="text-button" onClick={() => { setDateFrom(""); setDateTo(""); setPage(1); }}>清除时间</button>}
        </div>
        {(region.length || company.length || policy.length || tech.length || segment.length) > 0 && (
          <div className="selected-filters">
            {[
              ["区域", region, setRegion],
              ["企业", company, setCompany],
              ["政策", policy, setPolicy],
              ["技术", tech, setTech],
              ["板块", segment, setSegment]
            ].map(([label, values, setter]) =>
              (values as string[]).map((value) => (
                <button key={`${label}-${value}`} className="selected-chip" onClick={() => (setter as (values: string[]) => void)((values as string[]).filter((item) => item !== value))}>
                  {label as string}：{value}<X size={12} />
                </button>
              ))
            )}
          </div>
        )}
      </section>
      <section className="panel result-panel">
        <div className="result-head">
          <span>命中 <b>{total}</b> 条资讯</span>
          <span className="toolbar-note">第 {page} / {pages} 页 · 每页 {pageSize} 条</span>
        </div>
        {loading ? <Spinner /> : error ? <PageError message={error} retry={load} /> : items.length ? (
          <div className="news-table">
            <div className="news-table-head"><span>资讯</span><span>区域 / 企业</span><span>来源网站</span><span>标签</span><span>发布时间</span><span>收藏</span></div>
            {items.map((item) => (
              <div key={item.id} className="news-table-row" role="button" tabIndex={0} onClick={() => onOpenNews(item.id)} onKeyDown={(event) => event.key === "Enter" && onOpenNews(item.id)}>
                <span className="news-main"><small>{item.id}</small><b>{item.title}</b><em>{item.summary}</em></span>
                <span>{item.region}<small>{item.company || "未标注企业"}</small></span>
                <span className="news-source">{newsSourceLabel(item)}</span>
                <span className="tag-cloud">{item.tags.slice(0, 3).map((tag) => <TagChip key={tag.id} name={tag.name} />)}</span>
                <span>{item.published_at.replace("T", " ").slice(0, 16)}</span>
                <span className="favorite-cell">
                  <button
                    className={`favorite-button ${favoriteIds.has(item.id) ? "active" : ""}`}
                    title={favoriteIds.has(item.id) ? "取消收藏" : "收藏资讯"}
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleFavorite(item);
                    }}
                  >
                    <Star size={15} fill={favoriteIds.has(item.id) ? "currentColor" : "none"} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        ) : <EmptyState title="没有匹配资讯" description="调整时间、关键词或标签条件后重试。" action={<button className="btn" onClick={clear}>清空条件</button>} />}
        <div className="pagination">
          <span className="toolbar-note">多条件组合检索</span>
          <div>
            <button disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={15} /></button>
            <span>{page}</span>
            <button disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={15} /></button>
          </div>
        </div>
      </section>
    </div>
  );
}

export function FavoritesPage({ onOpenNews, onNavigate }: CommonProps) {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = () => {
    setLoading(true);
    setError("");
    api.favorites()
      .then((result) => setItems(result.items))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const removeFavorite = async (item: NewsItem) => {
    try {
      await api.unfavoriteNews(item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch (err) {
      alert(errorMessage(err));
    }
  };

  return (
    <div className="page">
      <PageHeader
        kicker="Saved research"
        title="我的收藏"
        description="集中查看当前账号收藏的市场资讯，并可直接进入详情或取消收藏。"
        actions={<button className="btn" onClick={load}><RefreshCw size={16} />刷新</button>}
      />
      <section className="panel result-panel">
        <div className="result-head">
          <span>已收藏 <b>{items.length}</b> 条资讯</span>
          <span className="toolbar-note">收藏仅对当前账号可见</span>
        </div>
        {loading ? <Spinner label="正在读取收藏资讯" /> : error ? <PageError message={error} retry={load} /> : items.length ? (
          <div className="news-table">
            <div className="news-table-head"><span>资讯</span><span>区域 / 企业</span><span>来源网站</span><span>标签</span><span>发布时间</span><span>收藏</span></div>
            {items.map((item) => (
              <div key={item.id} className="news-table-row" role="button" tabIndex={0} onClick={() => onOpenNews(item.id)} onKeyDown={(event) => event.key === "Enter" && onOpenNews(item.id)}>
                <span className="news-main"><small>{item.id}</small><b>{item.title}</b><em>{item.summary}</em></span>
                <span>{item.region}<small>{item.company || "未标注企业"}</small></span>
                <span className="news-source">{newsSourceLabel(item)}</span>
                <span className="tag-cloud">{item.tags.slice(0, 3).map((tag) => <TagChip key={tag.id} name={tag.name} />)}</span>
                <span>{item.published_at.replace("T", " ").slice(0, 16)}</span>
                <span className="favorite-cell">
                  <button className="favorite-button active" title="取消收藏" onClick={(event) => { event.stopPropagation(); removeFavorite(item); }}>
                    <Star size={15} fill="currentColor" />
                  </button>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="还没有收藏资讯" description="在资讯清单或详情页点击星标后，会显示在这里。" action={<button className="btn" onClick={() => onNavigate("news")}>前往资讯清单</button>} />
        )}
      </section>
    </div>
  );
}

export function InternalPage({ user }: CommonProps) {
  const [items, setItems] = useState<InternalDocument[]>([]);
  const [keyword, setKeyword] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [viewId, setViewId] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () => {
    setLoading(true);
    setError("");
    api.internalDocuments(new URLSearchParams({ keyword, date_from: dateFrom, date_to: dateTo, page_size: "100" }))
      .then((result) => {
        setItems(result.items);
        setTotal(result.total);
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  };
  useEffect(load, [keyword, dateFrom, dateTo]);

  const upload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const result = await api.uploadInternalDocument(file);
      setViewId(result.document.id);
      load();
    } catch (err) {
      alert(errorMessage(err));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="page">
      <PageHeader
        kicker="Internal knowledge"
        title="内部资讯"
        description="上传企业内部的 PDF、Word 和文本资料，系统完成标题与概述后由创建者确认发布。"
        actions={
          user.role === "admin" ? (
            <>
              <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,.md" hidden onChange={(event) => upload(event.target.files?.[0])} />
              <button className="btn primary" disabled={uploading} onClick={() => fileRef.current?.click()}>
                <Upload size={16} />{uploading ? "正在提取与总结" : "上传内部文件"}
              </button>
            </>
          ) : undefined
        }
      />
      <section className="panel internal-toolbar">
        <label className="search-box">
          <Search size={17} />
          <input value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="搜索内部资讯标题、概述、正文或标签" />
        </label>
        <div className="date-range-filter internal-date-filter">
          <span><Calendar size={14} />发布时间</span>
          <label>从<input type="datetime-local" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
          <label>至<input type="datetime-local" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
          {(dateFrom || dateTo) && <button className="text-button" onClick={() => { setDateFrom(""); setDateTo(""); }}>清除时间</button>}
        </div>
        <button className="btn" onClick={load}><RefreshCw size={15} />刷新</button>
      </section>
      <section className="panel result-panel">
        <div className="result-head">
          <span>共 <b>{total}</b> 份内部资料</span>
          <span className="toolbar-note">{user.role === "admin" ? "待确认资料仅管理员可见" : "仅展示已确认内部资讯"}</span>
        </div>
        {loading ? <Spinner label="正在读取内部资讯" /> : error ? <PageError message={error} retry={load} /> : items.length ? (
          <div className="internal-list">
            <div className="internal-row internal-head"><span>资料</span><span>原始文件</span><span>标签</span><span>上传信息</span><span>状态</span></div>
            {items.map((item) => (
              <div key={item.id} className="internal-row" role="button" tabIndex={0} onClick={() => setViewId(item.id)} onKeyDown={(event) => event.key === "Enter" && setViewId(item.id)}>
                <span className="internal-main"><small>{item.id}</small><strong>{item.title}</strong><em>{item.summary}</em></span>
                <span className="internal-file"><FileText size={15} /><b>{item.original_filename}</b><small>{formatFileSize(item.file_size)}</small></span>
                <span className="tag-cloud">{item.tags.slice(0, 4).map((tag) => <TagChip key={tag.id} name={tag.name} />)}</span>
                <span>{item.uploader_name}<small>{item.created_at.replace("T", " ").slice(0, 16)}</small></span>
                <span className={`status-pill ${item.status === "confirmed" ? "visible" : "draft"}`}>{item.status === "confirmed" ? "已确认" : "待确认"}</span>
              </div>
            ))}
          </div>
        ) : <EmptyState title="暂无内部资讯" description={user.role === "admin" ? "上传文件并确认后，资料会进入全员可检索范围。" : "管理员确认上传资料后会显示在这里。"} />}
      </section>
      {viewId && (
        <InternalDocumentViewer
          id={viewId}
          user={user}
          onClose={() => setViewId("")}
          onSaved={load}
        />
      )}
    </div>
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function InternalDocumentViewer({
  id,
  user,
  onClose,
  onSaved
}: {
  id: string;
  user: User;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [document, setDocument] = useState<InternalDocument | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [body, setBody] = useState("");
  const [tagIds, setTagIds] = useState<Set<string>>(new Set());
  const [tagPickerCategoryId, setTagPickerCategoryId] = useState("");
  const [tagSearch, setTagSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const editable = user.role === "admin";

  const applyDocument = (value: InternalDocument) => {
    setDocument(value);
    setTitle(value.title);
    setSummary(value.summary);
    setBody(value.body);
    setTagIds(new Set(value.tags.map((tag) => tag.id)));
  };
  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.internalDocument(id),
      editable ? api.categories() : Promise.resolve({ categories: [] as Category[] })
    ])
      .then(([result, categoryResult]) => {
        applyDocument(result.document);
        setCategories(categoryResult.categories);
      })
      .catch((err) => alert(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [id, editable]);

  const saveMetadata = async () => {
    const result = await api.updateInternalDocument(id, {
      title,
      summary,
      body,
      tagIds: [...tagIds]
    });
    applyDocument(result.document);
    onSaved();
    return result.document;
  };
  const save = async () => {
    setSaving(true);
    try {
      await saveMetadata();
    } catch (err) {
      alert(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  const confirm = async () => {
    if (!window.confirm("确认发布这份内部资讯？确认后其他用户可检索。")) return;
    setSaving(true);
    try {
      await saveMetadata();
      await api.confirmInternalDocument(id);
      onSaved();
      onClose();
    } catch (err) {
      alert(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  const pickerCategory = categories.find((category) => category.id === tagPickerCategoryId);
  const pickerTags = pickerCategory?.tags.filter((tag) => {
    if (tag.status !== "active") return false;
    const query = tagSearch.trim().toLowerCase();
    return !query || `${tag.name} ${tag.code} ${tag.keywords}`.toLowerCase().includes(query);
  }) || [];

  if (loading || !document) {
    return <Modal title="内部资讯预览" onClose={onClose}><Spinner label="正在读取内部资讯" /></Modal>;
  }
  return (
    <>
    <Modal
      title={editable ? "内部资讯预览与编辑" : document.title}
      subtitle={`${document.original_filename} · ${document.uploader_name} 上传于 ${document.created_at.replace("T", " ").slice(0, 16)}`}
      onClose={onClose}
      wide
      footer={
        <>
          <a className="btn" href={document.fileUrl} target="_blank" rel="noreferrer"><ExternalLink size={15} />查看原始文件</a>
          <span className="toolbar-note">{document.status === "confirmed" ? `已确认 · ${document.confirmed_at?.replace("T", " ").slice(0, 16)}` : "待创建者确认"}</span>
          <button className="btn" onClick={onClose}>关闭</button>
          {editable && <button className="btn" onClick={save} disabled={saving}>{saving ? "保存中" : "保存修改"}</button>}
          {editable && document.canConfirm && <button className="btn primary" onClick={confirm} disabled={saving}><Check size={15} />保存并确认发布</button>}
        </>
      }
    >
      <div className="internal-preview">
        <div className="internal-meta">
          <span><FileText size={14} />{document.original_filename}</span>
          <span>{formatFileSize(document.file_size)}</span>
          <span>{document.summary_mode === "ai" ? "自动总结" : "基础总结"}</span>
          <span className={`status-pill ${document.status === "confirmed" ? "visible" : "draft"}`}>{document.status === "confirmed" ? "已确认" : "待确认"}</span>
        </div>
        {editable ? (
          <div className="form-stack">
            <label>标题<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
            <label>描述<textarea rows={4} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
            <div className="internal-tag-editor">
              <strong>标签</strong>
              {categories.map((category) => (
                <div key={category.id}>
                  <small>{category.name}</small>
                  <span className="selected-tag-list">
                    {category.tags.filter((tag) => tag.status === "active" && tagIds.has(tag.id)).map((tag) => (
                      <button
                        type="button"
                        key={tag.id}
                        className="selected-tag"
                        title={`删除标签：${tag.name}`}
                        onClick={() => {
                          const next = new Set(tagIds);
                          next.delete(tag.id);
                          setTagIds(next);
                        }}
                      >
                        {tag.name}<X size={11} />
                      </button>
                    ))}
                    {!category.tags.some((tag) => tag.status === "active" && tagIds.has(tag.id)) && <em>暂无标签</em>}
                  </span>
                  <button
                    type="button"
                    className="tag-add-button"
                    title={`从${category.name}标签中选择`}
                    onClick={() => {
                      setTagSearch("");
                      setTagPickerCategoryId(category.id);
                    }}
                  >
                    <Plus size={14} />
                  </button>
                </div>
              ))}
            </div>
            <label>正文预览<textarea className="internal-body-editor" rows={16} value={body} onChange={(event) => setBody(event.target.value)} /></label>
          </div>
        ) : (
          <>
            <div className="ai-summary"><strong>内容概述</strong><p>{document.summary}</p></div>
            <div className="tag-cloud">{document.tags.map((tag) => <TagChip key={tag.id} name={tag.name} />)}</div>
            <article className="reader-paper internal-document-body">{document.body}</article>
          </>
        )}
      </div>
    </Modal>
    {pickerCategory && (
      <Modal
        title={`选择${pickerCategory.name}标签`}
        subtitle="可搜索标签名称、编码或关键词，点击标签添加或移除。"
        onClose={() => setTagPickerCategoryId("")}
        footer={<><span className="toolbar-note">已选择 {pickerCategory.tags.filter((tag) => tagIds.has(tag.id)).length} 个标签</span><button className="btn primary" onClick={() => setTagPickerCategoryId("")}>完成</button></>}
      >
        <div className="tag-picker">
          <label className="search-box"><Search size={16} /><input autoFocus value={tagSearch} onChange={(event) => setTagSearch(event.target.value)} placeholder={`搜索${pickerCategory.name}标签`} /></label>
          <div className="tag-picker-list">
            {pickerTags.map((tag) => {
              const selected = tagIds.has(tag.id);
              return (
                <button
                  key={tag.id}
                  className={`tag-picker-option ${selected ? "active" : ""}`}
                  onClick={() => {
                    const next = new Set(tagIds);
                    selected ? next.delete(tag.id) : next.add(tag.id);
                    setTagIds(next);
                  }}
                >
                  <span><strong>{tag.name}</strong><small>{tag.code} · {tag.keywords || "无关键词"}</small></span>
                  {selected && <Check size={15} />}
                </button>
              );
            })}
            {!pickerTags.length && <EmptyState title="没有匹配标签" description="尝试更换名称、编码或关键词。" />}
          </div>
        </div>
      </Modal>
    )}
    </>
  );
}

export function AdminPage({ user, onOpenNews }: CommonProps) {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams({ keyword: query, page_size: "100" });
    if (statusFilter) params.set("status", statusFilter);
    api.adminNews(params)
      .then((result) => setItems(result.items))
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  };
  useEffect(load, [query, statusFilter]);

  if (user.role !== "admin") {
    return <div className="page"><EmptyState title="无权访问资讯管理" description="当前账号为普通市场研究员，管理操作需要管理员角色。" /></div>;
  }
  const toggle = (id: string) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };
  const confirmUnpublish = async () => {
    try {
      await api.bulkUnpublish([...selected], reason);
      setBulkOpen(false);
      setSelected(new Set());
      setReason("");
      load();
    } catch (err) {
      alert(errorMessage(err));
    }
  };
  return (
    <div className="page">
      <PageHeader
        kicker="Content operations"
        title="资讯管理"
        description="查询平台资讯并按稳定编号批量下架；下架后会立即影响资讯清单、收藏展示和日报选稿。"
        actions={
          <button className="btn danger" disabled={!selected.size} onClick={() => setBulkOpen(true)}><Trash2 size={16} />批量下架 {selected.size || ""}</button>
        }
      />
      <section className="panel admin-toolbar">
        <label className="search-box"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索编号、标题、来源、区域" /></label>
        <select className="select-control" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="">全部状态</option>
          <option value="visible">可见</option>
          <option value="unpublished">已下架</option>
        </select>
        <button className="btn" onClick={load}><RefreshCw size={15} />刷新</button>
      </section>
      <section className="panel result-panel">
        {loading ? <Spinner /> : error ? <PageError message={error} retry={load} /> : (
          <div className="admin-table">
            <div className="admin-row administration-head"><span /><span>资讯编号</span><span>标题</span><span>区域</span><span>接收时间</span><span>状态</span></div>
            {items.map((item) => (
              <div className="admin-row" key={item.id}>
                <span><input type="checkbox" checked={selected.has(item.id)} onChange={() => toggle(item.id)} /></span>
                <button className="id-link" onClick={() => onOpenNews(item.id)}>{item.id}</button>
                <span className="admin-title">{item.title}<small>{newsSourceLabel(item)} · {item.tags.slice(0, 3).map((tag) => tag.name).join(" · ")}</small></span>
                <span>{item.region}</span>
                <span>{item.received_at?.replace("T", " ").slice(0, 16)}</span>
                <span className={`status-pill ${item.status}`}>{item.status === "visible" ? "可见" : "已下架"}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      {bulkOpen && (
        <Modal title="核对并下架资讯" subtitle="已下架资讯会立即从资讯清单、收藏展示和日报选稿中排除。" onClose={() => setBulkOpen(false)} footer={<><button className="btn" onClick={() => setBulkOpen(false)}>取消</button><button className="btn danger" disabled={!reason.trim()} onClick={confirmUnpublish}>确认下架</button></>}>
          <div className="bulk-summary"><strong>{selected.size}</strong><span>条资讯将被下架</span></div>
          <label>下架原因<textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={4} placeholder="例如：来源已撤稿，内容不再有效" /></label>
        </Modal>
      )}
    </div>
  );
}

const blankTag = {
  id: "",
  category_id: "",
  name: "",
  code: "",
  keywords: "",
  match_mode: "hybrid",
  rule: "",
  exclude_rule: "",
  sort_order: 1,
  status: "active"
};

export function TagsPage({ user }: CommonProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState<Tag | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const [testTitle, setTestTitle] = useState("欧洲市场公布新一轮电动汽车政策讨论");
  const [testContent, setTestContent] = useState("欧盟委员会讨论进口电动汽车政策执行细则，涉及欧洲市场销售规划与关税范围。");
  const [testResult, setTestResult] = useState<{ summary: string; matches: { name: string; code: string; evidence: string }[] } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState("");
  const [newCategory, setNewCategory] = useState({ name: "", code: "", rule: "", sortOrder: 6, enabled: true });

  const load = async () => {
    setLoading(true);
    try {
      const result = await api.categories();
      setCategories(result.categories);
      setSelectedId((current) => current || result.categories[0]?.id || "");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);
  const selected = categories.find((category) => category.id === selectedId);
  const patchSelected = (patch: Partial<Category>) =>
    setCategories((items) => items.map((item) => item.id === selectedId ? { ...item, ...patch } : item));

  const saveCategory = async () => {
    if (!selected) return;
    try {
      await api.updateCategory(selected.id, {
        name: selected.name,
        code: selected.code,
        rule: selected.rule,
        sortOrder: selected.sort_order,
        enabled: selected.enabled
      });
      alert("标签大类规则已保存");
      load();
    } catch (err) {
      alert(errorMessage(err));
    }
  };
  const createCategory = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const result = await api.createCategory(newCategory);
      setCategoryOpen(false);
      setNewCategory({ name: "", code: "", rule: "", sortOrder: categories.length + 1, enabled: true });
      await load();
      setSelectedId(result.id);
    } catch (err) {
      alert(errorMessage(err));
    }
  };
  const saveTag = async (tag: Tag, event: FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    try {
      const payload = {
        categoryId: selected.id,
        name: tag.name,
        code: tag.code,
        keywords: tag.keywords,
        matchMode: tag.match_mode,
        rule: tag.rule,
        excludeRule: tag.exclude_rule,
        sortOrder: tag.sort_order,
        status: tag.status
      };
      if (tag.id) await api.updateTag(tag.id, payload);
      else await api.createTag(payload);
      setTagOpen(null);
      await load();
    } catch (err) {
      alert(errorMessage(err));
    }
  };
  const removeTag = async (tag: Tag) => {
    if (!window.confirm(`确认删除标签“${tag.name}”？历史资讯关联会保留。`)) return;
    try {
      await api.deleteTag(tag.id);
      await load();
    } catch (err) {
      alert(errorMessage(err));
    }
  };
  const runTest = async () => {
    if (!selected) return;
    try {
      setTestResult(await api.testCategory(selected.id, testTitle, testContent));
    } catch (err) {
      alert(errorMessage(err));
    }
  };
  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  const exportTags = async () => {
    if (!selected) return;
    try {
      const result = await api.exportTags(selected.id, selected.code);
      downloadBlob(result.blob, result.filename);
    } catch (err) {
      alert(errorMessage(err));
    }
  };
  const downloadTemplate = async () => {
    try {
      const result = await api.downloadTagTemplate();
      downloadBlob(result.blob, result.filename);
    } catch (err) {
      alert(errorMessage(err));
    }
  };
  const importTags = async () => {
    if (!selected || !importFile) return;
    setImporting(true);
    setImportResult("");
    try {
      const result = await api.importTags(selected.id, importFile);
      setImportResult(`导入完成：新增 ${result.created} 个，更新 ${result.updated} 个`);
      setImportFile(null);
      await load();
      setTimeout(() => setImportOpen(false), 700);
    } catch (err) {
      if (err instanceof ApiError) {
        const details = err.details as { errors?: { row: number; message: string }[] } | null;
        const lines = details?.errors?.slice(0, 5).map((item) => `第 ${item.row} 行：${item.message}`) || [];
        setImportResult([err.message, ...lines].join("\n"));
      } else {
        setImportResult(errorMessage(err));
      }
    } finally {
      setImporting(false);
    }
  };
  if (loading) return <Spinner label="正在读取标签规则" />;
  if (error) return <PageError message={error} retry={load} />;

  return (
    <div className="page">
      <PageHeader
        kicker="Classification rules"
        title="标签规则"
        description="维护标签大类与单标签规则，统一管理资讯分类与筛选口径。"
        actions={user.role === "admin" ? (
          <>
            <button className="btn" onClick={() => setTestOpen(true)}><Sparkles size={16} />规则测试</button>
            <button className="btn primary" onClick={() => {
              const next = { ...blankTag, category_id: selectedId, sort_order: (selected?.tags.length || 0) + 1 };
              setTagOpen(next);
            }}><Plus size={16} />新增标签</button>
          </>
        ) : undefined}
      />
      <div className="tag-layout">
        <aside className="panel category-panel">
          <div className="panel-heading"><div><strong>标签大类</strong><span>{categories.length} 个业务分类</span></div></div>
          <div className="category-list">
            {categories.map((category) => (
              <button key={category.id} className={category.id === selectedId ? "active" : ""} onClick={() => setSelectedId(category.id)}>
                <span><b>{category.name}</b><small>{category.code}</small></span>
                <em>{category.tags.length} 标签</em>
              </button>
            ))}
          </div>
          {user.role === "admin" && <button className="btn soft category-add" onClick={() => setCategoryOpen(true)}><Plus size={15} />新增大类</button>}
        </aside>
        <section className="panel category-surface">
          {selected ? (
            <>
              <div className="category-head">
                <div><h2>{selected.name}</h2><span>{selected.code} · {selected.tags.length} 个标签</span></div>
                <label className="switch-row"><span>{selected.enabled ? "已启用" : "已停用"}</span><input type="checkbox" checked={selected.enabled} disabled={user.role !== "admin"} onChange={(event) => patchSelected({ enabled: event.target.checked })} /></label>
              </div>
              <div className="category-rule-form">
                <label>大类名称<input value={selected.name} disabled={user.role !== "admin"} onChange={(event) => patchSelected({ name: event.target.value })} /></label>
                <label>展示顺序<input type="number" min={1} value={selected.sort_order} disabled={user.role !== "admin"} onChange={(event) => patchSelected({ sort_order: Number(event.target.value) })} /></label>
                <label className="full">大类识别规则<textarea rows={3} value={selected.rule} disabled={user.role !== "admin"} onChange={(event) => patchSelected({ rule: event.target.value })} /></label>
                {user.role === "admin" && <button className="btn primary save-rule" onClick={saveCategory}>保存大类规则</button>}
              </div>
              <div className="tag-table">
                <div className="tag-batch-toolbar">
                  <span>当前大类：{selected.name} · 导入时按标签编码执行新增或更新</span>
                  {user.role === "admin" && (
                    <div>
                      <button className="btn soft" onClick={() => { setImportResult(""); setImportFile(null); setImportOpen(true); }}><Upload size={15} />批量导入</button>
                      <button className="btn soft" onClick={exportTags}><Download size={15} />导出当前大类</button>
                    </div>
                  )}
                </div>
                <div className="tag-row tag-head"><span>名称</span><span>编码</span><span>关键词与别名</span><span>规则摘要</span><span>状态</span><span>操作</span></div>
                {selected.tags.map((tag) => (
                  <div className="tag-row" key={tag.id}>
                    <span><b>{tag.name}</b></span>
                    <code>{tag.code}</code>
                    <span>{tag.keywords || "未设置"}</span>
                    <span title={tag.rule}>{tag.rule}</span>
                    <span className={`status-pill ${tag.status}`}>{tag.status === "active" ? "启用" : "停用"}</span>
                    <span className="row-actions">
                      <button disabled={user.role !== "admin"} onClick={() => setTagOpen({ ...tag })}>更新</button>
                      <button disabled={user.role !== "admin"} className="danger-text" onClick={() => removeTag(tag)}>删除</button>
                    </span>
                  </div>
                ))}
                {!selected.tags.length && <EmptyState title="当前大类还没有标签" description="新增标签后，资讯分类与智能检索可继续使用该分类。" />}
              </div>
            </>
          ) : <EmptyState title="请选择标签大类" />}
        </section>
      </div>

      {categoryOpen && (
        <Modal title="新增标签大类" onClose={() => setCategoryOpen(false)}>
          <form className="form-stack" onSubmit={createCategory}>
            <label>大类名称<input required value={newCategory.name} onChange={(event) => setNewCategory({ ...newCategory, name: event.target.value })} /></label>
            <label>大类编码<input required value={newCategory.code} onChange={(event) => setNewCategory({ ...newCategory, code: event.target.value.toUpperCase() })} /></label>
            <label>展示顺序<input type="number" min={1} value={newCategory.sortOrder} onChange={(event) => setNewCategory({ ...newCategory, sortOrder: Number(event.target.value) })} /></label>
            <label>识别规则<textarea required rows={4} value={newCategory.rule} onChange={(event) => setNewCategory({ ...newCategory, rule: event.target.value })} /></label>
            <div className="modal-actions"><button type="button" className="btn" onClick={() => setCategoryOpen(false)}>取消</button><button className="btn primary" type="submit">创建大类</button></div>
          </form>
        </Modal>
      )}
      {tagOpen && (
        <TagEditor tag={tagOpen} onChange={setTagOpen} onSave={(tag, event) => saveTag(tag, event)} onClose={() => setTagOpen(null)} />
      )}
      {testOpen && (
        <Modal title="识别测试" subtitle="当前 Demo 使用关键词规则模拟识别，不改变已保存配置。" onClose={() => setTestOpen(false)} wide>
          <div className="form-stack">
            <label>测试标题<input value={testTitle} onChange={(event) => setTestTitle(event.target.value)} /></label>
            <label>详情或概述<textarea rows={5} value={testContent} onChange={(event) => setTestContent(event.target.value)} /></label>
            <button className="btn primary align-end" onClick={runTest}><Sparkles size={15} />运行测试</button>
            {testResult && <div className="test-result"><strong>{testResult.summary}</strong>{testResult.matches.map((match) => <p key={match.code}><b>{match.name}</b> · {match.evidence}</p>)}</div>}
          </div>
        </Modal>
      )}
      {importOpen && selected && (
        <Modal
          title="批量导入标签"
          subtitle={`目标大类：${selected.name}（${selected.code}）`}
          onClose={() => !importing && setImportOpen(false)}
          footer={
            <>
              <button className="btn" disabled={importing} onClick={downloadTemplate}><Download size={15} />下载模板</button>
              <button className="btn" disabled={importing} onClick={() => setImportOpen(false)}>取消</button>
              <button className="btn primary" disabled={!importFile || importing} onClick={importTags}><Upload size={15} />{importing ? "导入中" : "确认导入"}</button>
            </>
          }
        >
          <div className="form-stack">
            <div className="notice">同编码标签会更新，新编码会创建；任一数据校验失败时整批不写入。单次最多 1000 条。</div>
            <label>CSV 文件<input type="file" accept=".csv,text/csv" onChange={(event) => setImportFile(event.target.files?.[0] || null)} /></label>
            {importFile && <div className="import-file"><FileText size={16} /><span>{importFile.name}<small>{Math.ceil(importFile.size / 1024)} KB</small></span></div>}
            {importResult && <pre className={`import-result ${importResult.startsWith("导入完成") ? "success" : "error"}`}>{importResult}</pre>}
          </div>
        </Modal>
      )}
    </div>
  );
}

function TagEditor({
  tag,
  onChange,
  onSave,
  onClose
}: {
  tag: Tag;
  onChange: (tag: Tag) => void;
  onSave: (tag: Tag, event: FormEvent) => void;
  onClose: () => void;
}) {
  return (
    <Modal title={tag.id ? "更新标签" : "新增标签"} onClose={onClose}>
      <form className="form-grid" onSubmit={(event) => onSave(tag, event)}>
        <label>标签名称<input required value={tag.name} onChange={(event) => onChange({ ...tag, name: event.target.value })} /></label>
        <label>标签编码<input required readOnly={Boolean(tag.id)} value={tag.code} onChange={(event) => onChange({ ...tag, code: event.target.value.toUpperCase() })} /></label>
        <label>关键词与别名<input value={tag.keywords} onChange={(event) => onChange({ ...tag, keywords: event.target.value })} /></label>
        <label>匹配方式<select value={tag.match_mode} onChange={(event) => onChange({ ...tag, match_mode: event.target.value })}><option value="hybrid">语义与关键词结合</option><option value="semantic">AI 语义</option><option value="keyword">关键词</option></select></label>
        <label>排序<input type="number" min={1} value={tag.sort_order} onChange={(event) => onChange({ ...tag, sort_order: Number(event.target.value) })} /></label>
        <label>状态<select value={tag.status} onChange={(event) => onChange({ ...tag, status: event.target.value })}><option value="active">启用</option><option value="inactive">停用</option></select></label>
        <label className="full">标签匹配规则<textarea required rows={3} value={tag.rule} onChange={(event) => onChange({ ...tag, rule: event.target.value })} /></label>
        <label className="full">排除条件<textarea rows={2} value={tag.exclude_rule} onChange={(event) => onChange({ ...tag, exclude_rule: event.target.value })} /></label>
        <div className="modal-actions full"><button type="button" className="btn" onClick={onClose}>取消</button><button className="btn primary" type="submit">{tag.id ? "确认更新" : "创建标签"}</button></div>
      </form>
    </Modal>
  );
}

export function DailyPage({ user, onOpenNews }: CommonProps) {
  const [schemes, setSchemes] = useState<DailyScheme[]>([]);
  const [reports, setReports] = useState<DailyReport[]>([]);
  const [selectedScheme, setSelectedScheme] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rulesOpen, setRulesOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [promptDraft, setPromptDraft] = useState("");
  const [scheduleEnabled, setScheduleEnabled] = useState(true);
  const [scheduleTime, setScheduleTime] = useState("09:00");
  const [running, setRunning] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [existingReportId, setExistingReportId] = useState("");
  const [dailyPeriod, setDailyPeriod] = useState<"week" | "last-week" | "month" | "all" | "custom">("week");
  const [dailyDateFrom, setDailyDateFrom] = useState(() => weekRange().dateFrom);
  const [dailyDateTo, setDailyDateTo] = useState(() => weekRange().dateTo);
  const [readerId, setReaderId] = useState("");
  const [editorId, setEditorId] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const [schemeResult, reportResult] = await Promise.all([
        user.role === "admin" ? api.dailySchemes() : Promise.resolve({ schemes: [] as DailyScheme[] }),
        api.dailyReports()
      ]);
      setSchemes(schemeResult.schemes);
      setReports(reportResult.reports);
      setSelectedScheme((current) => current || schemeResult.schemes[0]?.id || "");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);
  const scheme = schemes.find((item) => item.id === selectedScheme);
  const filteredReports = reports.filter((report) =>
    (!dailyDateFrom || report.business_date >= dailyDateFrom)
    && (!dailyDateTo || report.business_date <= dailyDateTo)
  );
  const chooseDailyPeriod = (period: "week" | "last-week" | "month" | "all") => {
    setDailyPeriod(period);
    if (period === "week") {
      const range = weekRange();
      setDailyDateFrom(range.dateFrom);
      setDailyDateTo(range.dateTo);
    } else if (period === "last-week") {
      const range = weekRange(-1);
      setDailyDateFrom(range.dateFrom);
      setDailyDateTo(range.dateTo);
    } else if (period === "month") {
      const range = monthRange();
      setDailyDateFrom(range.dateFrom);
      setDailyDateTo(range.dateTo);
    } else {
      setDailyDateFrom("");
      setDailyDateTo("");
    }
  };

  const openRules = () => {
    if (!scheme) return;
    setPromptDraft(scheme.prompt);
    setRulesOpen(true);
  };

  const openSchedule = () => {
    if (!scheme) return;
    setScheduleEnabled(scheme.scheduleEnabled);
    setScheduleTime(scheme.scheduleTime || "09:00");
    setScheduleOpen(true);
  };

  const saveRules = async () => {
    if (!scheme || promptDraft.trim().length < 20) return;
    setSavingConfig(true);
    try {
      const result = await api.updateDailyPrompt(scheme.id, promptDraft.trim());
      setSchemes((items) => items.map((item) => item.id === scheme.id ? result.scheme : item));
      setRulesOpen(false);
      alert("日报规则已保存");
    } catch (err) {
      alert(errorMessage(err));
    } finally {
      setSavingConfig(false);
    }
  };

  const saveSchedule = async () => {
    if (!scheme) return;
    setSavingConfig(true);
    try {
      const result = await api.updateDailySchedule(scheme.id, {
        scheduleEnabled,
        scheduleTime
      });
      setSchemes((items) => items.map((item) => item.id === scheme.id ? result.scheme : item));
      setScheduleOpen(false);
      alert("日报定时任务已保存");
    } catch (err) {
      alert(errorMessage(err));
    } finally {
      setSavingConfig(false);
    }
  };

  const startDailyReport = async () => {
    if (!scheme || user.role !== "admin" || running) return;
    setRunning(true);
    try {
      const result = await api.runDailyReport(scheme.id);
      await load();
      setEditorId(result.id);
    } catch (err) {
      if (err instanceof ApiError && err.code === "REPORT_EXISTS_TODAY") {
        const reportId = (err.details as { reportId?: string } | null)?.reportId || "";
        setExistingReportId(reportId);
      } else {
        alert(errorMessage(err));
      }
    } finally {
      setRunning(false);
    }
  };

  const publishReport = async (report: DailyReport) => {
    if (!window.confirm(`确认发布“${report.title}”？发布后所有用户都能查看。`)) return;
    try {
      await api.publishReport(report.id);
      await load();
    } catch (err) {
      alert(errorMessage(err));
    }
  };
  if (loading) return <Spinner label="正在读取日报与发送记录" />;
  if (error) return <PageError message={error} retry={load} />;

  return (
    <div className="page">
      <PageHeader
        kicker="Market daily brief"
        title="市场动态日报"
        description={user.role === "admin" ? "按管理员配置的板块优先级规则整理近 2 天资讯；每日生成一份待发布日报。" : "查看已发布的市场动态日报、历史版本与团队反馈。"}
        actions={user.role === "admin" && scheme ? (
          <>
            <button className="btn" onClick={openRules}><SlidersHorizontal size={15} />配置日报规则</button>
            <button className="btn" onClick={openSchedule}><Calendar size={15} />配置定时任务</button>
            <button className="btn primary" onClick={startDailyReport} disabled={running}><Play size={15} />{running ? "编制中" : "立即编制日报"}</button>
          </>
        ) : undefined}
      />
      {user.role === "admin" && scheme && (
        <section className="panel scheme-bar">
          <div><span>当前方案</span><strong>{scheme.name}</strong></div>
          <div><span>取值窗口</span><strong>近 2 天获取的资讯</strong></div>
          <div><span>定时任务</span><strong>{scheme.scheduleEnabled ? `每日 ${scheme.scheduleTime}（北京时间）` : "已关闭"}</strong></div>
          <div><span>最近定时执行</span><strong>{scheme.lastScheduleRunAt ? `${scheme.lastScheduleRunAt.replace("T", " ").slice(0, 16)} · ${dailyRunStatusLabel(scheme.lastScheduleStatus) || "已执行"}` : "尚未执行"}</strong></div>
        </section>
      )}
      <section className="panel daily-date-filter">
        <div className="daily-date-filter-title">
          <Calendar size={15} />
          <div><strong>日报时间筛选</strong><span>默认展示本周日报</span></div>
        </div>
        <div className="segmented">
          <button className={dailyPeriod === "week" ? "active" : ""} onClick={() => chooseDailyPeriod("week")}>本周</button>
          <button className={dailyPeriod === "last-week" ? "active" : ""} onClick={() => chooseDailyPeriod("last-week")}>上周</button>
          <button className={dailyPeriod === "month" ? "active" : ""} onClick={() => chooseDailyPeriod("month")}>本月</button>
          <button className={dailyPeriod === "all" ? "active" : ""} onClick={() => chooseDailyPeriod("all")}>全部</button>
        </div>
        <label>从<input type="date" value={dailyDateFrom} onChange={(event) => { setDailyPeriod("custom"); setDailyDateFrom(event.target.value); }} /></label>
        <label>至<input type="date" value={dailyDateTo} onChange={(event) => { setDailyPeriod("custom"); setDailyDateTo(event.target.value); }} /></label>
      </section>
      <section className="daily-list">
        {filteredReports.map((report) => (
          <article key={report.id} className="daily-card">
            <span className="daily-date"><b>{report.business_date.slice(5).replace("-", ".")}</b><small>{report.business_date.slice(0, 4)}</small></span>
            <button className="daily-copy" onClick={() => setReaderId(report.id)}>
              <strong>{report.title}</strong>
              <p>{report.summary}</p>
              <small>{report.sections.reduce((sum, section) => sum + section.items.length, 0)} 条重点资讯 · {report.creatorType === "ai" ? "AI 创建" : "管理员创建"} · 更新于 {(report.updated_at || report.created_at).replace("T", " ").slice(0, 16)}</small>
            </button>
            <span className={`status-pill ${report.status === "published" ? "visible" : "draft"}`}>{report.status === "published" ? "已发布" : "待发布"}</span>
            <div className="daily-card-actions">
              {user.role === "admin" && <button className="text-button" onClick={() => setEditorId(report.id)}>编辑</button>}
              {user.role === "admin" && report.status === "pending_publish" && <button className="btn primary compact" onClick={() => publishReport(report)}>发布</button>}
              <button className="icon-button" title="阅读日报" onClick={() => setReaderId(report.id)}><ChevronRight size={17} /></button>
            </div>
          </article>
        ))}
        {!filteredReports.length && <EmptyState title="当前时间范围暂无日报" description="调整时间筛选后重试。" />}
      </section>
      {readerId && <ReportReader id={readerId} onClose={() => setReaderId("")} onOpenNews={onOpenNews} onChanged={load} />}
      {editorId && <DailyEditor id={editorId} onClose={() => setEditorId("")} onSaved={load} />}
      {rulesOpen && (
        <Modal
          title="配置日报规则"
          subtitle="这里只配置业务优先级 Prompt。系统会将 Prompt 与近 2 天的候选资讯一起提交给 LLM。"
          onClose={() => setRulesOpen(false)}
          wide
          footer={<><button className="btn" onClick={() => setRulesOpen(false)}>取消</button><button className="btn primary" onClick={saveRules} disabled={savingConfig}>{savingConfig ? "保存中" : "保存规则"}</button></>}
        >
          <div className="daily-prompt-editor">
            <label>日报规则 Prompt<textarea rows={14} value={promptDraft} onChange={(event) => setPromptDraft(event.target.value)} placeholder="描述各板块的业务优先级、筛选偏好和信息取舍原则" /></label>
            <div className="notice">
              后端固定要求 LLM 输出日报标题、摘要以及“市场动态 / 竞对情报 / 产品趋势”三个板块的资讯编号。后端会校验编号是否来自近 2 天候选资讯、是否重复，再生成日报。
            </div>
          </div>
        </Modal>
      )}
      {scheduleOpen && (
        <Modal
          title="配置定时任务"
          subtitle="定时任务按北京时间每天执行一次；若当日已有日报，则跳过自动生成。"
          onClose={() => setScheduleOpen(false)}
          footer={<><button className="btn" onClick={() => setScheduleOpen(false)}>取消</button><button className="btn primary" onClick={saveSchedule} disabled={savingConfig}>{savingConfig ? "保存中" : "保存定时任务"}</button></>}
        >
          <div className="schedule-config">
            <label className="switch-row"><input type="checkbox" checked={scheduleEnabled} onChange={(event) => setScheduleEnabled(event.target.checked)} />启用每日自动编制</label>
            <label>每日执行时间（北京时间）<input type="time" value={scheduleTime} onChange={(event) => setScheduleTime(event.target.value)} /></label>
            <div className="notice">任务将整理近 2 天获取的可见资讯，按已配置的板块优先级评分，生成当日唯一一份待发布日报。</div>
          </div>
        </Modal>
      )}
      {existingReportId && (
        <Modal
          title="当日日报已存在"
          subtitle="当日已经生成了一版本日报，不允许重新生成日报。"
          onClose={() => setExistingReportId("")}
          footer={<><button className="btn" onClick={() => setExistingReportId("")}>取消</button><button className="btn primary" onClick={() => { setEditorId(existingReportId); setExistingReportId(""); }}>前往编辑当日日报</button></>}
        >
          <div className="notice">如需按最新规则更新内容，请进入当日日报编辑页面，点击“重新生成”。</div>
        </Modal>
      )}
    </div>
  );
}

function DailyEditor({
  id,
  onClose,
  onSaved
}: {
  id: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [report, setReport] = useState<DailyReport | null>(null);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [sections, setSections] = useState<DailyReport["sections"]>([]);
  const [pickerSection, setPickerSection] = useState("");
  const [pickerTab, setPickerTab] = useState<"market" | "favorites">("market");
  const [marketItems, setMarketItems] = useState<NewsItem[]>([]);
  const [favoriteItems, setFavoriteItems] = useState<NewsItem[]>([]);
  const [pickerSelected, setPickerSelected] = useState<Set<string>>(new Set());
  const [pickerKeyword, setPickerKeyword] = useState("");
  const [pickerNewsId, setPickerNewsId] = useState("");
  const [pickerDateFrom, setPickerDateFrom] = useState("");
  const [pickerDateTo, setPickerDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const applyReport = (value: DailyReport) => {
    setReport(value);
    setTitle(value.title);
    setSummary(value.summary);
    setSections(value.sections);
  };
  const load = () => {
    setLoading(true);
    api.reportDetail(id)
      .then((result) => applyReport(result.report))
      .catch((err) => alert(errorMessage(err)))
      .finally(() => setLoading(false));
  };
  useEffect(load, [id]);

  const openPicker = async (sectionName: string) => {
    setPickerSection(sectionName);
    setPickerSelected(new Set());
    setPickerTab("market");
    setPickerKeyword("");
    setPickerNewsId("");
    setPickerDateFrom("");
    setPickerDateTo("");
    try {
      const [market, favorites] = await Promise.all([
        api.news(new URLSearchParams({ page_size: "100", sort: "newest" })),
        api.favorites()
      ]);
      setMarketItems(market.items);
      setFavoriteItems(favorites.items);
    } catch (err) {
      alert(errorMessage(err));
    }
  };

  const filteredPickerSources = useMemo(() => {
    const keyword = pickerKeyword.trim().toLowerCase();
    const newsId = pickerNewsId.trim().toLowerCase();
    const filterItems = (items: NewsItem[]) => items.filter((item) => {
      const publishedDate = item.published_at.slice(0, 10);
      const matchesKeyword = !keyword || [item.title, item.summary, item.body ?? ""]
        .some((value) => value.toLowerCase().includes(keyword));
      const matchesId = !newsId || item.id.toLowerCase().includes(newsId);
      const matchesFrom = !pickerDateFrom || publishedDate >= pickerDateFrom;
      const matchesTo = !pickerDateTo || publishedDate <= pickerDateTo;
      return matchesKeyword && matchesId && matchesFrom && matchesTo;
    });
    return {
      market: filterItems(marketItems),
      favorites: filterItems(favoriteItems)
    };
  }, [marketItems, favoriteItems, pickerKeyword, pickerNewsId, pickerDateFrom, pickerDateTo]);
  const visiblePickerItems = pickerTab === "market" ? filteredPickerSources.market : filteredPickerSources.favorites;
  const existingIds = new Set(sections.flatMap((section) => section.items.map((item) => item.newsId)));
  const addSelectedNews = () => {
    if (!pickerSection) return;
    setSections((current) => current.map((section) => {
      if (section.name !== pickerSection) return section;
      const allPickerItems = new Map(
        [...marketItems, ...favoriteItems].map((item) => [item.id, item])
      );
      const additions = [...allPickerItems.values()]
        .filter((item) => pickerSelected.has(item.id) && !existingIds.has(item.id))
        .map((item) => ({
          newsId: item.id,
          title: item.title,
          text: item.summary,
          source: item.source,
          date: item.published_at.slice(0, 10)
        }));
      return { ...section, items: [...section.items, ...additions] };
    }));
    setPickerSection("");
  };

  const removeNews = (sectionName: string, newsId: string) => {
    setSections((current) => current.map((section) =>
      section.name === sectionName
        ? { ...section, items: section.items.filter((item) => item.newsId !== newsId) }
        : section
    ));
  };

  const persist = async () => {
    const result = await api.updateReport(id, { title, summary, sections });
    applyReport(result.report);
    return result.report;
  };
  const save = async (close = false) => {
    setSaving(true);
    try {
      await persist();
      onSaved();
      if (close) onClose();
    } catch (err) {
      alert(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  const publish = async () => {
    if (!window.confirm("确认发布这期日报？发布后所有用户都能查看，编辑已发布日报不会再次发送通知。")) return;
    setSaving(true);
    try {
      await persist();
      await api.publishReport(id);
      onSaved();
      onClose();
    } catch (err) {
      alert(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  const regenerate = async () => {
    if (!window.confirm("将按最新日报规则重新分析近 2 天资讯，并替换当前日报的板块与摘要。是否继续？")) return;
    setRegenerating(true);
    try {
      const result = await api.regenerateReport(id);
      applyReport(result.report);
      onSaved();
      alert("日报已按最新规则重新生成");
    } catch (err) {
      alert(errorMessage(err));
    } finally {
      setRegenerating(false);
    }
  };

  if (loading || !report) {
    return <Modal title="编辑日报" onClose={onClose}><Spinner label="正在读取日报内容" /></Modal>;
  }

  return (
    <>
      <Modal
        title="编辑日报"
        subtitle={`${report.business_date} · ${report.status === "published" ? "已发布，修改不会发送更新通知" : "待发布"}`}
        onClose={onClose}
        wide
        footer={
          <>
            <span className="toolbar-note">{report.status === "published" ? "已发布版本可直接修订" : "发布后对全部用户可见"}</span>
            <button className="btn" onClick={regenerate} disabled={saving || regenerating}><RefreshCw size={15} />{regenerating ? "重新生成中" : "重新生成"}</button>
            <button className="btn" onClick={onClose} disabled={saving}>关闭</button>
            <button className="btn" onClick={() => save(false)} disabled={saving}>{saving ? "保存中" : "保存修改"}</button>
            {report.status === "pending_publish" && <button className="btn primary" onClick={publish} disabled={saving}><Send size={15} />保存并发布</button>}
          </>
        }
      >
        <div className="report-editor">
          <label>日报标题<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
          <label>综合总结<textarea rows={6} value={summary} onChange={(event) => setSummary(event.target.value)} /></label>
          {sections.map((section, index) => (
            <section className="report-editor-section" key={section.name}>
              <header>
                <h3><span>0{index + 1}</span>{section.name}</h3>
                <button className="btn soft" onClick={() => openPicker(section.name)}><Plus size={14} />添加资讯</button>
              </header>
              {section.items.length ? section.items.map((item) => (
                <div className="report-editor-item" key={item.newsId}>
                  <div><strong>{item.title}</strong><small>{item.source} · {item.date} · {item.newsId}{item.valueScore ? ` · 价值评分 ${item.valueScore}` : ""}</small><p>{item.text}</p>{item.reason && <small>入选原因：{item.reason}</small>}</div>
                  <button className="text-button danger-text" onClick={() => removeNews(section.name, item.newsId)}>移除</button>
                </div>
              )) : <p className="muted report-section-empty">本板块暂无资讯，点击“添加资讯”进行选择。</p>}
            </section>
          ))}
        </div>
      </Modal>
      {pickerSection && (
        <Modal
          title={`为“${pickerSection}”选择资讯`}
          subtitle="可从市场资讯或当前账号的收藏中选择，已加入其他板块的资讯会自动排除。"
          onClose={() => setPickerSection("")}
          wide
          footer={<><span className="toolbar-note">已选择 {pickerSelected.size} 条</span><button className="btn" onClick={() => setPickerSection("")}>取消</button><button className="btn primary" disabled={!pickerSelected.size} onClick={addSelectedNews}>加入本板块</button></>}
        >
          <div className="source-tabs">
            <button className={pickerTab === "market" ? "active" : ""} onClick={() => setPickerTab("market")}>市场资讯 <small>{filteredPickerSources.market.length}/{marketItems.length}</small></button>
            <button className={pickerTab === "favorites" ? "active" : ""} onClick={() => setPickerTab("favorites")}>我的收藏 <small>{filteredPickerSources.favorites.length}/{favoriteItems.length}</small></button>
          </div>
          <div className="picker-filters">
            <label>标题 / 内容<input value={pickerKeyword} onChange={(event) => setPickerKeyword(event.target.value)} placeholder="搜索标题、概述或正文" /></label>
            <label>资讯编号<input value={pickerNewsId} onChange={(event) => setPickerNewsId(event.target.value)} placeholder="例如 MI-MOCK-R-001" /></label>
            <label>发布时间从<input type="date" value={pickerDateFrom} onChange={(event) => setPickerDateFrom(event.target.value)} /></label>
            <label>发布时间至<input type="date" value={pickerDateTo} onChange={(event) => setPickerDateTo(event.target.value)} /></label>
            <button className="btn" onClick={() => { setPickerKeyword(""); setPickerNewsId(""); setPickerDateFrom(""); setPickerDateTo(""); }}>清空筛选</button>
          </div>
          <div className="news-picker-list">
            {visiblePickerItems.map((item) => {
              const added = existingIds.has(item.id);
              return (
                <label key={item.id} className={`news-picker-item ${added ? "disabled" : ""}`}>
                  <input
                    type="checkbox"
                    disabled={added}
                    checked={pickerSelected.has(item.id)}
                    onChange={() => {
                      const next = new Set(pickerSelected);
                      next.has(item.id) ? next.delete(item.id) : next.add(item.id);
                      setPickerSelected(next);
                    }}
                  />
                  <span><strong>{item.title}</strong><small>{item.region} · {item.source} · {item.published_at.slice(0, 10)}</small><p>{item.summary}</p></span>
                  {added && <em>已在日报中</em>}
                </label>
              );
            })}
            {!visiblePickerItems.length && <EmptyState title="没有匹配资讯" description="调整标题/内容、资讯编号或发布时间范围后重试。" />}
          </div>
        </Modal>
      )}
    </>
  );
}

function ReportReader({
  id,
  onClose,
  onOpenNews,
  onChanged
}: {
  id: string;
  onClose: () => void;
  onOpenNews: (id: string) => void;
  onChanged: () => void;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.reportDetail>> | null>(null);
  const [comment, setComment] = useState("");
  const load = () => api.reportDetail(id).then(setData).catch((err) => alert(errorMessage(err)));
  useEffect(() => { load(); }, [id]);
  if (!data) return <Modal title="日报详情" onClose={onClose}><Spinner label="正在读取日报快照" /></Modal>;
  const { report, reactions, comments } = data;
  const react = async (reaction: "like" | "dislike") => {
    await api.reactReport(id, reactions.mine === reaction ? null : reaction);
    await load();
  };
  const submitComment = async (event: FormEvent) => {
    event.preventDefault();
    if (!comment.trim()) return;
    await api.commentReport(id, comment);
    setComment("");
    await load();
    onChanged();
  };
  return (
    <Modal
      title={report.title}
      subtitle={`${report.business_date} · ${report.status === "published" ? "已发布" : "待发布预览"}`}
      onClose={onClose}
      wide
      footer={report.status === "published" ? (
        <form className="comment-dock" onSubmit={submitComment}>
          <textarea rows={2} maxLength={1000} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="分享你的观察（最多 1000 字）" />
          <button className="btn primary" type="submit"><Send size={15} />发表评论</button>
        </form>
      ) : undefined}
    >
      <article className="reader-paper">
        <div className="reader-meta">MARKET INTELLIGENCE · {report.business_date.replaceAll("-", ".")} · 第 {report.version} 版</div>
        <div className="reader-summary"><strong>本期总结</strong><p>{report.summary}</p></div>
        {report.sections.map((section, index) => (
          <section key={section.name} className="reader-section">
            <h3><span>0{index + 1}</span>{section.name}</h3>
            {section.items.length ? section.items.map((item) => (
              <div className="reader-item" key={item.newsId}>
                <div><strong>{item.title}</strong><p>{item.text}</p><small>{item.source} · {item.date} · {item.newsId}</small></div>
                <button className="btn soft" onClick={() => onOpenNews(item.newsId)}><ExternalLink size={14} />资讯</button>
              </div>
            )) : <p className="muted">本期暂无该板块重点资讯。</p>}
          </section>
        ))}
        {report.status === "published" && (
          <>
            <div className="feedback-row">
              <button className={`reaction ${reactions.mine === "like" ? "active" : ""}`} onClick={() => react("like")}><ThumbsUp size={15} />赞 {reactions.like}</button>
              <button className={`reaction ${reactions.mine === "dislike" ? "active" : ""}`} onClick={() => react("dislike")}><ThumbsDown size={15} />踩 {reactions.dislike}</button>
            </div>
            <div className="comments">
              <h3>评论 · {comments.length}</h3>
              {comments.map((item) => <div className="comment" key={item.id}><strong>{item.display_name}</strong><small>{item.created_at.replace("T", " ").slice(0, 16)}</small><p>{item.content}</p></div>)}
            </div>
          </>
        )}
      </article>
    </Modal>
  );
}

