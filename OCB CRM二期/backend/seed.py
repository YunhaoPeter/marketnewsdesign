from __future__ import annotations

import hashlib
import json
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any


BEIJING = timezone(timedelta(hours=8))


def now_text() -> str:
    return datetime.now(BEIJING).replace(microsecond=0).isoformat()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 260_000)
    return f"{salt.hex()}${digest.hex()}"


CATEGORY_ROWS = [
    ("cat-region", "区域", "REGION", "判断资讯涉及的业务市场，不以媒体所在地作为市场。", 1, 1),
    ("cat-company", "企业", "COMPANY", "识别资讯主体涉及的目标企业；客户、竞品和合作关系作为属性。", 2, 1),
    ("cat-policy", "政策法规", "POLICY", "识别政策、法规和监管信息，并区分讨论、公布与生效阶段。", 3, 1),
    ("cat-tech", "技术", "TECH", "识别动力电池、补能、智能驾驶和整车平台等技术主题。", 4, 1),
    ("cat-segment", "板块", "SEGMENT", "识别资讯所属业务板块与车型范围。", 5, 1),
]

TAG_ROWS = [
    ("tag-eu", "cat-region", "欧洲", "REG-EU", "Europe,欧盟,欧洲市场", "hybrid", "资讯涉及欧洲市场、欧盟政策或欧洲业务布局时命中。"),
    ("tag-na", "cat-region", "北美", "REG-NA", "North America,美国,加拿大", "hybrid", "资讯涉及美国或加拿大市场业务时命中。"),
    ("tag-jk", "cat-region", "日韩", "REG-JK", "日本,韩国,Japan,Korea", "hybrid", "资讯涉及日本或韩国市场业务时命中。"),
    ("tag-sea", "cat-region", "东南亚", "REG-SEA", "东南亚,ASEAN,泰国,印尼,越南", "hybrid", "资讯涉及东南亚国家市场业务时命中。"),
    ("tag-sa", "cat-region", "南美", "REG-SA", "南美,巴西,智利,LATAM", "semantic", "资讯涉及南美主要市场业务与政策时命中。"),
    ("tag-me", "cat-region", "中东", "REG-ME", "中东,海湾,GCC,阿联酋,沙特", "hybrid", "资讯涉及中东市场政策、销售或项目时命中。"),
    ("tag-byd", "cat-company", "比亚迪", "COM-BYD", "BYD,比亚迪", "hybrid", "资讯主体或关键业务对象为比亚迪时命中。"),
    ("tag-tesla", "cat-company", "特斯拉", "COM-TESLA", "Tesla,特斯拉", "hybrid", "资讯主体或关键业务对象为特斯拉时命中。"),
    ("tag-vw", "cat-company", "大众集团", "COM-VW", "Volkswagen,VW,大众", "hybrid", "资讯主体或关键业务对象为大众集团时命中。"),
    ("tag-toyota", "cat-company", "丰田", "COM-TOYOTA", "Toyota,丰田", "hybrid", "资讯主体或关键业务对象为丰田时命中。"),
    ("tag-saic", "cat-company", "上汽集团", "COM-SAIC", "SAIC,上汽", "hybrid", "资讯主体或关键业务对象为上汽集团时命中。"),
    ("tag-geely", "cat-company", "吉利汽车", "COM-GEELY", "Geely,吉利", "hybrid", "资讯主体或关键业务对象为吉利汽车时命中。"),
    ("tag-tariff", "cat-policy", "关税政策", "POL-TARIFF", "关税,tariff,进口税", "hybrid", "资讯涉及进口关税、贸易措施或执行口径时命中。"),
    ("tag-subsidy", "cat-policy", "补贴政策", "POL-SUBSIDY", "补贴,incentive,税收优惠", "hybrid", "资讯涉及购车补贴、税收优惠或产业支持时命中。"),
    ("tag-emission", "cat-policy", "排放法规", "POL-EMISSION", "排放,emission,碳排", "semantic", "资讯涉及排放标准或碳排监管时命中。"),
    ("tag-local", "cat-policy", "本地化要求", "POL-LOCAL", "本地化,local content,国产化", "hybrid", "资讯涉及本地采购、组装或数据合规要求时命中。"),
    ("tag-battery", "cat-tech", "动力电池", "TEC-BATTERY", "电池,battery,电芯,平台", "hybrid", "资讯涉及动力电池技术、产能或供应链时命中。"),
    ("tag-charging", "cat-tech", "充电网络", "TEC-CHARGING", "充电,charging,补能", "hybrid", "资讯涉及充电设施、补能网络或充电技术时命中。"),
    ("tag-adas", "cat-tech", "智能驾驶", "TEC-ADAS", "智能驾驶,自动驾驶,ADAS", "semantic", "资讯涉及驾驶辅助或自动驾驶道路测试时命中。"),
    ("tag-platform", "cat-tech", "整车平台", "TEC-PLATFORM", "整车平台,车型平台,platform", "semantic", "资讯涉及整车架构、平台迭代或产品组合时命中。"),
    ("tag-bev", "cat-segment", "纯电乘用车", "SEG-BEV", "纯电,BEV,电动车", "hybrid", "资讯涉及纯电乘用车产品或市场时命中。"),
    ("tag-phev", "cat-segment", "插混乘用车", "SEG-PHEV", "插混,PHEV,混合动力", "hybrid", "资讯涉及插混乘用车产品或市场时命中。"),
    ("tag-luxury", "cat-segment", "高端车型", "SEG-LUX", "高端,豪华,luxury", "semantic", "资讯明确涉及高端或豪华车型时命中。"),
    ("tag-compact", "cat-segment", "紧凑车型", "SEG-COMPACT", "紧凑,小型,compact", "semantic", "资讯明确涉及紧凑型或小型车型时命中。"),
]

COUNTRIES = {
    "欧洲": ["德国", "法国", "英国", "西班牙"],
    "北美": ["美国", "加拿大", "墨西哥"],
    "日韩": ["日本", "韩国"],
    "东南亚": ["泰国", "印尼", "越南", "马来西亚"],
    "南美": ["巴西", "智利", "哥伦比亚"],
    "中东": ["阿联酋", "沙特阿拉伯", "卡塔尔"],
}

COMPANIES = ["比亚迪", "特斯拉", "大众集团", "丰田", "上汽集团", "吉利汽车"]
COMPANY_TAG = {
    "比亚迪": "tag-byd",
    "特斯拉": "tag-tesla",
    "大众集团": "tag-vw",
    "丰田": "tag-toyota",
    "上汽集团": "tag-saic",
    "吉利汽车": "tag-geely",
}
REGION_TAG = {
    "欧洲": "tag-eu",
    "北美": "tag-na",
    "日韩": "tag-jk",
    "东南亚": "tag-sea",
    "南美": "tag-sa",
    "中东": "tag-me",
}

TOPICS = [
    {
        "title": "电动汽车进口政策进入执行细则讨论阶段",
        "summary": "主管部门就进口电动汽车的执行口径、适用车型和在途货物安排展开讨论，最终安排仍待正式公布。",
        "policy": "关税政策",
        "tech": "整车平台",
        "segment": "纯电乘用车",
        "tags": ["tag-tariff", "tag-bev", "tag-platform"],
    },
    {
        "title": "车企加快本地产能与供应链布局",
        "summary": "多家车企公布本地组装与电池配套投资计划，项目仍处于分阶段建设与供应商定点阶段。",
        "policy": "本地化要求",
        "tech": "动力电池",
        "segment": "纯电乘用车",
        "tags": ["tag-local", "tag-battery", "tag-bev"],
    },
    {
        "title": "新一代电池平台进入量产验证",
        "summary": "企业披露新一代电池平台正在开展量产验证，重点覆盖快充、热管理与循环寿命。",
        "policy": "排放法规",
        "tech": "动力电池",
        "segment": "高端车型",
        "tags": ["tag-battery", "tag-luxury", "tag-emission"],
    },
    {
        "title": "公共充电网络扩建计划公布",
        "summary": "当地主管部门发布充电设施建设计划，重点覆盖城市通勤走廊与跨城高速节点。",
        "policy": "补贴政策",
        "tech": "充电网络",
        "segment": "紧凑车型",
        "tags": ["tag-charging", "tag-subsidy", "tag-compact"],
    },
    {
        "title": "新能源乘用车注册量保持增长",
        "summary": "公开注册数据显示新能源乘用车登记量环比增长，统计口径包含纯电与插混。",
        "policy": "补贴政策",
        "tech": "整车平台",
        "segment": "插混乘用车",
        "tags": ["tag-subsidy", "tag-phev", "tag-platform"],
    },
    {
        "title": "智能驾驶道路测试新指引发布",
        "summary": "新指引明确道路测试申请材料、数据记录与安全员配置要求，未直接涉及量产准入。",
        "policy": "本地化要求",
        "tech": "智能驾驶",
        "segment": "高端车型",
        "tags": ["tag-adas", "tag-local", "tag-luxury"],
    },
    {
        "title": "紧凑型纯电产品组合出现调整",
        "summary": "企业宣布调整紧凑型纯电车型配置与上市节奏，部分版本延后交付。",
        "policy": "排放法规",
        "tech": "整车平台",
        "segment": "紧凑车型",
        "tags": ["tag-compact", "tag-bev", "tag-platform"],
    },
    {
        "title": "插混车型阶段性支持方案进入意见征集",
        "summary": "主管部门就插混车型阶段性支持方案征求意见，尚未形成最终政策。",
        "policy": "补贴政策",
        "tech": "整车平台",
        "segment": "插混乘用车",
        "tags": ["tag-subsidy", "tag-phev", "tag-platform"],
    },
    {
        "title": "高速沿线充电站点覆盖继续扩大",
        "summary": "充电运营商公布高速沿线新站点计划，新增站点将分批投运。",
        "policy": "本地化要求",
        "tech": "充电网络",
        "segment": "纯电乘用车",
        "tags": ["tag-charging", "tag-bev", "tag-local"],
    },
    {
        "title": "本地组装项目完成首阶段设备调试",
        "summary": "本地组装项目完成首阶段设备调试，后续将开展试生产与人员培训。",
        "policy": "本地化要求",
        "tech": "整车平台",
        "segment": "紧凑车型",
        "tags": ["tag-local", "tag-platform", "tag-compact"],
    },
    {
        "title": "电池供应链项目公布阶段投资计划",
        "summary": "企业公布电池材料与整包配套投资计划，项目将根据需求分批建设。",
        "policy": "补贴政策",
        "tech": "动力电池",
        "segment": "纯电乘用车",
        "tags": ["tag-battery", "tag-bev", "tag-subsidy"],
    },
    {
        "title": "高端纯电车型更新区域上市节奏",
        "summary": "企业调整高端纯电车型的区域上市节奏与配置组合，市场交付安排同步更新。",
        "policy": "排放法规",
        "tech": "整车平台",
        "segment": "高端车型",
        "tags": ["tag-luxury", "tag-bev", "tag-platform"],
    },
]

SOURCES = [
    "全球汽车政策观察",
    "海外汽车产业周刊",
    "区域市场数据简报",
    "电动化技术观察",
    "出行与补能研究",
    "汽车商业评论（示例）",
]

RECENT_SOURCES = [
    "全球汽车政策观察",
    "海外汽车产业周刊",
    "区域市场数据简报",
    "电动化技术观察",
    "出行与补能研究",
    "汽车商业评论（示例）",
    "欧洲汽车市场通讯",
    "北美汽车产业观察",
    "日韩出行研究",
    "东南亚汽车市场简报",
    "拉美汽车产业周刊",
    "中东汽车商业观察",
]


def seed_database(conn: sqlite3.Connection) -> None:
    created_at = now_text()
    conn.executemany(
        """
        INSERT INTO users(id, username, display_name, password_hash, role, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        [
            (1, "analyst", "市场研究员", hash_password("demo123"), "analyst", created_at),
            (2, "admin", "系统管理员", hash_password("admin123"), "admin", created_at),
        ],
    )

    conn.executemany(
        """
        INSERT INTO tag_categories(id, name, code, rule, sort_order, enabled, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [(cid, name, code, rule, order, enabled, created_at, created_at) for cid, name, code, rule, order, enabled in CATEGORY_ROWS],
    )

    conn.executemany(
        """
        INSERT INTO tags(
          id, category_id, name, code, keywords, match_mode, rule, exclude_rule,
          sort_order, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, 'active', ?, ?)
        """,
        [
            (tag_id, category_id, name, code, keywords, mode, rule, index + 1, created_at, created_at)
            for index, (tag_id, category_id, name, code, keywords, mode, rule) in enumerate(TAG_ROWS)
        ],
    )

    base_date = datetime(2026, 11, 9, 15, 30, tzinfo=BEIJING)
    for index in range(60):
        topic = TOPICS[index % len(TOPICS)]
        region = list(COUNTRIES)[index % len(COUNTRIES)]
        country = COUNTRIES[region][index % len(COUNTRIES[region])]
        company = COMPANIES[(index + index // 6) % len(COMPANIES)]
        published = base_date - timedelta(days=index // 5, hours=index % 5)
        received = published + timedelta(minutes=8 + index % 9)
        news_id = f"MI-2026-{1100 + index:04d}"
        title_prefix = f"{country}{company}"
        title = f"{title_prefix}：{topic['title']}"
        summary = f"{country}市场，{company}相关动态。{topic['summary']}"
        body = (
            f"{summary}\n\n"
            f"公开信息显示，该事项涉及{country}市场的{topic['segment']}业务，"
            f"与{topic['policy']}和{topic['tech']}主题相关。当前信息仍以企业公告、"
            "主管部门文件和公开数据为准，后续需继续核对执行时间、适用范围与实际落地进度。\n\n"
            "研究团队建议分别记录政策讨论、正式公布和生效阶段，不将不同阶段的信息合并判断。"
        )
        source = SOURCES[index % len(SOURCES)]
        conn.execute(
            """
            INSERT INTO news(
              id, title, original_title, summary, body, source, source_url,
              published_at, received_at, region, company, policy, tech, segment,
              status, checksum, import_batch_id, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'visible', ?, NULL, ?, ?)
            """,
            (
                news_id,
                title,
                f"{company} market update: {topic['title']}",
                summary,
                body,
                source,
                f"https://example.com/news/{news_id.lower()}",
                published.isoformat(),
                received.isoformat(),
                region,
                company,
                topic["policy"],
                topic["tech"],
                topic["segment"],
                hashlib.sha256(body.encode("utf-8")).hexdigest(),
                created_at,
                created_at,
            ),
        )
        tag_ids = [REGION_TAG[region], COMPANY_TAG[company], *topic["tags"]]
        conn.executemany(
            """
            INSERT OR IGNORE INTO news_tags(news_id, tag_id, evidence, created_at)
            VALUES (?, ?, ?, ?)
            """,
            [(news_id, tag_id, "种子数据规则命中", created_at) for tag_id in tag_ids],
        )

    conn.execute(
        """
        INSERT INTO daily_schemes(
          id, name, region_filter, keyword_filter, threshold, per_section_limit,
          value_rule, recipients, auto_send, enabled, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)
        """,
        (
            "scheme-demo-1",
            "海外乘用车重点日报",
            "欧洲、北美、日韩、东南亚",
            "政策,车企,电池,充电",
            75,
            3,
            "优先政策变化、竞对产能与产品布局、电池和充电技术进展。",
            "market.team@example.com",
            created_at,
            created_at,
        ),
    )

    first_news = conn.execute("SELECT * FROM news ORDER BY published_at DESC LIMIT 5").fetchall()
    sections: list[dict[str, Any]] = [
        {"name": "市场动态", "items": []},
        {"name": "竞对情报", "items": []},
        {"name": "产品趋势", "items": []},
    ]
    for index, item in enumerate(first_news):
        section = sections[index % 3]
        section["items"].append(
            {
                "newsId": item["id"],
                "title": item["title"],
                "text": item["summary"],
                "source": item["source"],
                "date": item["published_at"][:10],
            }
        )
    report_summary = (
        "本期重点关注海外市场政策变化、主要车企区域布局与电动化技术进展。"
        "欧洲政策调整仍处执行细则讨论阶段，北美本地化投入与东南亚补能网络建设持续推进。"
        "建议销售与市场团队结合原始来源，持续核实政策时间、项目落地与区域业务计划。"
    )
    conn.execute(
        """
        INSERT INTO daily_reports(
          id, scheme_id, business_date, version, title, summary, sections_json,
          status, content_cutoff, delivery_json, created_at, sent_at
        ) VALUES (?, ?, ?, 1, ?, ?, ?, 'archived', ?, ?, ?, ?)
        """,
        (
            "report-demo-20261109",
            "scheme-demo-1",
            "2026-11-09",
            "海外乘用车市场动态日报",
            report_summary,
            json.dumps(sections, ensure_ascii=False),
            "2026-11-09T18:00:00+08:00",
            json.dumps({"success": 2, "failed": 0, "pending": 0}, ensure_ascii=False),
            created_at,
            created_at,
        ),
    )

    conn.execute(
        """
        INSERT INTO ai_settings(
          id, mode, base_url, api_key, model, timeout_ms, max_tool_rounds, system_prompt, updated_at
        ) VALUES (1, 'fallback', '', '', '', 30000, 4, ?, ?)
        """,
        (
            "你是海外乘用车市场研究助手。只依据工具返回的可见资讯回答，逐项关联来源；"
            "明确区分政策讨论、公布与生效阶段，不补造数字、日期或结论。",
            created_at,
        ),
    )


def seed_recent_mock_news(conn: sqlite3.Connection) -> None:
    """Keep a varied 48-hour test dataset available for daily-report testing."""

    current = datetime.now(BEIJING).replace(minute=0, second=0, microsecond=0)
    regions = list(COUNTRIES)
    created_at = now_text()
    rows: list[tuple[Any, ...]] = []
    tag_rows: list[tuple[str, str, str, str]] = []

    for index in range(36):
        topic = TOPICS[index % len(TOPICS)]
        region = regions[index % len(regions)]
        country = COUNTRIES[region][index % len(COUNTRIES[region])]
        company = COMPANIES[(index * 2 + index // 6) % len(COMPANIES)]
        source = RECENT_SOURCES[index % len(RECENT_SOURCES)]
        news_id = f"MI-MOCK-R-{index + 1:03d}"
        received = current - timedelta(hours=index * 1.15)
        published = received - timedelta(minutes=20 + index % 40)
        title = f"{country}{company}：{topic['title']}"
        summary = (
            f"{country}市场，{company}最新动态。{topic['summary']}"
            f"该信息来自{source}，用于本地日报规则与近 48 小时资讯测试。"
        )
        body = (
            f"{summary}\n\n"
            f"该资讯同时关联{region}区域、{company}、{topic['policy']}、"
            f"{topic['tech']}和{topic['segment']}标签。"
            "不同来源可能对政策阶段、项目进度和统计口径给出不同表述，"
            "日报生成时应结合发布时间、优先级规则和原始来源进行判断。"
        )
        checksum = hashlib.sha256(f"{title}{body}".encode("utf-8")).hexdigest()
        rows.append(
            (
                news_id,
                title,
                f"{company} market update: {topic['title']}",
                summary,
                body,
                source,
                f"https://example.com/mock-daily/{news_id.lower()}",
                published.isoformat(),
                received.isoformat(),
                region,
                company,
                topic["policy"],
                topic["tech"],
                topic["segment"],
                "visible",
                checksum,
                created_at,
                created_at,
            )
        )
        for tag_id in {REGION_TAG[region], COMPANY_TAG[company], *topic["tags"]}:
            tag_rows.append((news_id, tag_id, "近 48 小时测试数据规则命中", created_at))

    conn.executemany(
        """
        INSERT INTO news(
          id, title, original_title, summary, body, source, source_url,
          published_at, received_at, region, company, policy, tech, segment,
          status, checksum, import_batch_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          original_title = excluded.original_title,
          summary = excluded.summary,
          body = excluded.body,
          source = excluded.source,
          source_url = excluded.source_url,
          published_at = excluded.published_at,
          received_at = excluded.received_at,
          region = excluded.region,
          company = excluded.company,
          policy = excluded.policy,
          tech = excluded.tech,
          segment = excluded.segment,
          status = 'visible',
          checksum = excluded.checksum,
          updated_at = excluded.updated_at
        """,
        rows,
    )
    conn.executemany(
        """
        INSERT OR IGNORE INTO news_tags(news_id, tag_id, evidence, created_at)
        VALUES (?, ?, ?, ?)
        """,
        tag_rows,
    )
