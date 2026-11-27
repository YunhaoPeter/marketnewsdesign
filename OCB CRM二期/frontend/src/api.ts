export type User = {
  id: number;
  username: string;
  display_name: string;
  role: "analyst" | "admin";
};

export type Tag = {
  id: string;
  category_id: string;
  name: string;
  code: string;
  keywords: string;
  match_mode: string;
  rule: string;
  exclude_rule: string;
  sort_order: number;
  status: string;
};

export type Category = {
  id: string;
  name: string;
  code: string;
  rule: string;
  sort_order: number;
  enabled: boolean;
  tags: Tag[];
};

export type NewsItem = {
  id: string;
  title: string;
  original_title?: string;
  summary: string;
  body?: string;
  source: string;
  source_url?: string;
  published_at: string;
  received_at?: string;
  region: string;
  company: string;
  policy: string;
  tech: string;
  segment: string;
  status: "visible" | "unpublished";
  isFavorite?: boolean;
  tags: { id: string; name: string; code: string; category: string }[];
};

export type InternalDocument = {
  id: string;
  title: string;
  summary: string;
  body: string;
  original_filename: string;
  stored_path: string;
  mime_type: string;
  file_size: number;
  uploader_id: number;
  uploader_name: string;
  status: "pending_confirmation" | "confirmed";
  summary_mode: "ai" | "fallback";
  created_at: string;
  updated_at: string;
  confirmed_at: string | null;
  canConfirm: boolean;
  fileUrl: string;
  tags: { id: string; name: string; code: string; category: string }[];
};

export type Overview = {
  currentCount: number;
  allVisibleCount: number;
  regionCount: number;
  regions: { region: string; count: number }[];
  hotTags: { name: string; count: number }[];
  latest: NewsItem[];
};

export type NewsAnalytics = {
  total: number;
  companyCount: number;
  segmentCount: number;
  sourceCount: number;
  facets: {
    segments: string[];
    companies: string[];
    newsTypes: string[];
  };
  bySegment: { name: string; count: number }[];
  byCompany: { name: string; count: number }[];
  byType: { name: string; count: number }[];
  trend: { date: string; count: number }[];
  matrix: Record<string, Record<string, number>>;
};

export type Facets = Record<
  "region" | "company" | "policy" | "tech" | "segment" | "tags",
  { value: string; count: number }[] | { id: string; name: string; count: number }[]
>;

export type DailyScheme = {
  id: string;
  name: string;
  region_filter: string;
  keyword_filter: string;
  enabled: boolean;
  scheduleEnabled: boolean;
  scheduleTime: string;
  lastScheduleRunAt?: string | null;
  lastScheduleStatus?: string | null;
  prompt: string;
};

export type DailyReport = {
  id: string;
  scheme_id: string;
  business_date: string;
  version: number;
  title: string;
  summary: string;
  sections: { name: string; items: Record<string, string>[] }[];
  status: "pending_publish" | "published";
  creatorType: "ai" | "admin";
  content_cutoff: string;
  delivery: { success?: number; failed?: number; pending?: number };
  created_at: string;
  updated_at?: string;
  sent_at?: string;
  generationMeta?: {
    trigger?: string;
    generatedAt?: string;
    lookbackHours?: number;
    candidateCount?: number;
    selectedCount?: number;
  };
};

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(status: number, message: string, code = "API_ERROR", details: unknown = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    credentials: "include",
    ...init,
    headers: {
      ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init.headers ?? {})
    }
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload?.detail;
    throw new ApiError(
      response.status,
      detail?.message || payload?.message || `请求失败 HTTP ${response.status}`,
      detail?.code || payload?.code || "API_ERROR",
      detail
    );
  }
  return payload as T;
}

export const api = {
  me: () => request<{ user: User }>("/api/auth/me"),
  login: (username: string, password: string) =>
    request<{ user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password })
    }),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  overview: (dateFrom = "", dateTo = "") =>
    request<Overview & { ok: boolean }>(
      `/api/overview?date_from=${encodeURIComponent(dateFrom)}&date_to=${encodeURIComponent(dateTo)}`
    ),
  newsAnalytics: (
    dateFrom = "",
    dateTo = "",
    segment = "",
    company = "",
    newsType = ""
  ) =>
    request<NewsAnalytics & { ok: boolean }>(
      `/api/analytics/news?date_from=${encodeURIComponent(dateFrom)}&date_to=${encodeURIComponent(dateTo)}&segment=${encodeURIComponent(segment)}&company=${encodeURIComponent(company)}&news_type=${encodeURIComponent(newsType)}`
    ),
  facets: (dateFrom = "", dateTo = "") =>
    request<{ facets: Facets }>(
      `/api/news/facets?date_from=${encodeURIComponent(dateFrom)}&date_to=${encodeURIComponent(dateTo)}`
    ),
  news: (params: URLSearchParams) =>
    request<{ total: number; items: NewsItem[]; page: number; pageSize: number }>(
      `/api/news?${params.toString()}`
    ),
  newsDetail: (id: string) =>
    request<{ news: NewsItem; related: NewsItem[] }>(`/api/news/${encodeURIComponent(id)}`),
  adminNews: (params: URLSearchParams) =>
    request<{ total: number; items: NewsItem[] }>(`/api/admin/news?${params.toString()}`),
  favorites: () =>
    request<{ total: number; items: NewsItem[] }>("/api/favorites"),
  favoriteNews: (id: string) =>
    request<{ isFavorite: boolean }>(`/api/news/${encodeURIComponent(id)}/favorite`, {
      method: "POST"
    }),
  unfavoriteNews: (id: string) =>
    request<{ isFavorite: boolean }>(`/api/news/${encodeURIComponent(id)}/favorite`, {
      method: "DELETE"
    }),
  internalDocuments: (params: URLSearchParams) =>
    request<{ total: number; items: InternalDocument[]; page: number; pageSize: number }>(
      `/api/internal-documents?${params.toString()}`
    ),
  internalDocument: (id: string) =>
    request<{ document: InternalDocument }>(
      `/api/internal-documents/${encodeURIComponent(id)}`
    ),
  uploadInternalDocument: (file: File) => {
    const data = new FormData();
    data.append("file", file);
    return request<{ document: InternalDocument }>("/api/internal-documents/upload", {
      method: "POST",
      body: data
    });
  },
  updateInternalDocument: (id: string, payload: Record<string, unknown>) =>
    request<{ document: InternalDocument }>(
      `/api/internal-documents/${encodeURIComponent(id)}`,
      { method: "PUT", body: JSON.stringify(payload) }
    ),
  confirmInternalDocument: (id: string) =>
    request<{ document: InternalDocument }>(
      `/api/internal-documents/${encodeURIComponent(id)}/confirm`,
      { method: "POST" }
    ),
  bulkUnpublish: (newsIds: string[], reason: string) =>
    request<{ results: { newsId: string; status: string }[] }>("/api/news/bulk-unpublish", {
      method: "POST",
      body: JSON.stringify({ newsIds, reason })
    }),
  categories: () => request<{ categories: Category[] }>("/api/tag-categories"),
  createCategory: (payload: Record<string, unknown>) =>
    request<{ id: string }>("/api/tag-categories", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updateCategory: (id: string, payload: Record<string, unknown>) =>
    request<{ ok: boolean }>(`/api/tag-categories/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  createTag: (payload: Record<string, unknown>) =>
    request<{ id: string }>("/api/tags", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updateTag: (id: string, payload: Record<string, unknown>) =>
    request<{ ok: boolean }>(`/api/tags/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  deleteTag: (id: string) =>
    request<{ ok: boolean }>(`/api/tags/${id}`, { method: "DELETE" }),
  importTags: (categoryId: string, file: File) => {
    const data = new FormData();
    data.append("file", file);
    return request<{ total: number; created: number; updated: number }>(
      `/api/tags/import?category_id=${encodeURIComponent(categoryId)}`,
      { method: "POST", body: data }
    );
  },
  exportTags: async (categoryId: string, categoryCode: string) => {
    const response = await fetch(`/api/tags/export/${encodeURIComponent(categoryId)}`, {
      credentials: "include"
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new ApiError(
        response.status,
        payload?.detail?.message || "标签导出失败",
        payload?.detail?.code || "TAG_EXPORT_FAILED"
      );
    }
    return {
      blob: await response.blob(),
      filename: `tags-${categoryCode.toLowerCase()}.csv`
    };
  },
  downloadTagTemplate: async () => {
    const response = await fetch("/api/tags/import-template", { credentials: "include" });
    if (!response.ok) throw new ApiError(response.status, "模板下载失败", "TEMPLATE_DOWNLOAD_FAILED");
    return {
      blob: await response.blob(),
      filename: "tag-import-template.csv"
    };
  },
  testCategory: (id: string, title: string, content: string) =>
    request<{ matches: { name: string; code: string; evidence: string }[]; summary: string }>(
      `/api/tag-categories/${id}/test`,
      { method: "POST", body: JSON.stringify({ title, content }) }
    ),
  dailySchemes: () => request<{ schemes: DailyScheme[] }>("/api/daily/schemes"),
  updateDailyPrompt: (id: string, prompt: string) =>
    request<{ scheme: DailyScheme }>(`/api/daily/schemes/${id}/prompt`, {
      method: "PUT",
      body: JSON.stringify({ prompt })
    }),
  updateDailySchedule: (id: string, payload: Record<string, unknown>) =>
    request<{ scheme: DailyScheme }>(`/api/daily/schemes/${id}/schedule`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  dailyReports: (status = "") =>
    request<{ reports: DailyReport[] }>(`/api/daily/reports${status ? `?status=${status}` : ""}`),
  latestPublishedReport: () =>
    request<{ report: DailyReport | null }>("/api/daily/reports/latest-published"),
  reportDetail: (id: string) =>
    request<{
      report: DailyReport;
      reactions: { like: number; dislike: number; mine: string | null };
      comments: Record<string, string>[];
    }>(`/api/daily/reports/${id}`),
  runDailyReport: (schemeId: string) =>
    request<{ id: string; status: DailyReport["status"]; creatorType: string }>("/api/daily/reports/run", {
      method: "POST",
      body: JSON.stringify({ schemeId })
    }),
  updateReport: (id: string, payload: Record<string, unknown>) =>
    request<{ report: DailyReport }>(`/api/daily/reports/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  regenerateReport: (id: string) =>
    request<{ report: DailyReport }>(`/api/daily/reports/${id}/regenerate`, {
      method: "POST"
    }),
  publishReport: (id: string) =>
    request<{ status: "published"; delivery: Record<string, number> }>(
      `/api/daily/reports/${id}/publish`,
      { method: "POST" }
    ),
  reactReport: (id: string, reaction: "like" | "dislike" | null) =>
    request<{ ok: boolean }>(`/api/daily/reports/${id}/reaction`, {
      method: "PUT",
      body: JSON.stringify({ reaction })
    }),
  commentReport: (id: string, content: string) =>
    request<{ comment: Record<string, string> }>(`/api/daily/reports/${id}/comments`, {
      method: "POST",
      body: JSON.stringify({ content })
    }),
  aiSettings: () =>
    request<{ settings: Record<string, unknown> }>("/api/admin/ai-settings"),
  saveAISettings: (payload: Record<string, unknown>) =>
    request<{ settings: Record<string, unknown> }>("/api/admin/ai-settings", {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  adminHealth: () =>
    request<{
      service: Record<string, unknown>;
      ai: Record<string, unknown>;
    }>("/api/admin/health"),
  testAI: () =>
    request<{ message: string; mode: string; sample?: string }>(
      "/api/admin/ai-settings/test",
      { method: "POST" }
    ),
};

