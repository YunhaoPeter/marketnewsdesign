import { useState } from "react";
import { ComposableMap, Geographies, Geography, Graticule, Marker, Sphere } from "react-simple-maps";
import world from "world-atlas/countries-110m.json";

type RegionKey = "欧洲" | "北美" | "日韩" | "东南亚" | "南美" | "中东";

type RegionMeta = {
  color: string;
  hover: string;
  marker: [number, number];
  countries: string;
};

const REGION_META: Record<RegionKey, RegionMeta> = {
  欧洲: {
    color: "#3979a5",
    hover: "#2e688f",
    marker: [12, 52],
    countries: "德国、法国、英国、意大利、西班牙等"
  },
  北美: {
    color: "#c76550",
    hover: "#ad523f",
    marker: [-100, 45],
    countries: "美国、加拿大、墨西哥"
  },
  日韩: {
    color: "#d39a35",
    hover: "#ba8428",
    marker: [138, 37],
    countries: "日本、韩国"
  },
  东南亚: {
    color: "#168b82",
    hover: "#0f746d",
    marker: [108, 8],
    countries: "泰国、印尼、越南、马来西亚等"
  },
  南美: {
    color: "#7c9e50",
    hover: "#688844",
    marker: [-60, -18],
    countries: "巴西、智利、哥伦比亚、阿根廷等"
  },
  中东: {
    color: "#9b7654",
    hover: "#836144",
    marker: [47, 26],
    countries: "阿联酋、沙特、卡塔尔、阿曼等"
  }
};

const COUNTRY_REGION: Record<string, RegionKey> = {
  "008": "欧洲", "020": "欧洲", "040": "欧洲", "056": "欧洲", "070": "欧洲",
  "100": "欧洲", "191": "欧洲", "196": "欧洲", "203": "欧洲", "208": "欧洲",
  "233": "欧洲", "246": "欧洲", "250": "欧洲", "276": "欧洲", "300": "欧洲",
  "336": "欧洲", "348": "欧洲", "352": "欧洲", "372": "欧洲", "380": "欧洲",
  "428": "欧洲", "438": "欧洲", "440": "欧洲", "442": "欧洲", "470": "欧洲",
  "492": "欧洲", "498": "欧洲", "499": "欧洲", "528": "欧洲", "578": "欧洲",
  "616": "欧洲", "620": "欧洲", "642": "欧洲", "674": "欧洲", "688": "欧洲",
  "703": "欧洲", "705": "欧洲", "724": "欧洲", "752": "欧洲", "756": "欧洲",
  "804": "欧洲", "807": "欧洲", "826": "欧洲",
  "124": "北美", "484": "北美", "840": "北美",
  "392": "日韩", "410": "日韩",
  "096": "东南亚", "104": "东南亚", "116": "东南亚", "360": "东南亚",
  "418": "东南亚", "458": "东南亚", "608": "东南亚", "626": "东南亚",
  "702": "东南亚", "704": "东南亚", "764": "东南亚",
  "032": "南美", "068": "南美", "076": "南美", "152": "南美", "170": "南美",
  "218": "南美", "328": "南美", "600": "南美", "604": "南美", "740": "南美",
  "858": "南美", "862": "南美",
  "048": "中东", "364": "中东", "368": "中东", "376": "中东", "400": "中东",
  "414": "中东", "422": "中东", "512": "中东", "634": "中东", "682": "中东",
  "760": "中东", "784": "中东", "792": "中东", "887": "中东"
};

const COUNTRY_LABELS: Record<string, string> = {
  "032": "阿根廷", "036": "澳大利亚", "040": "奥地利", "056": "比利时",
  "076": "巴西", "124": "加拿大", "152": "智利", "156": "中国",
  "170": "哥伦比亚", "180": "刚果（金）", "203": "捷克", "208": "丹麦",
  "250": "法国", "276": "德国", "300": "希腊", "348": "匈牙利",
  "356": "印度", "360": "印度尼西亚", "364": "伊朗", "368": "伊拉克",
  "372": "爱尔兰", "376": "以色列", "380": "意大利", "392": "日本",
  "410": "韩国", "458": "马来西亚", "484": "墨西哥", "528": "荷兰",
  "554": "新西兰", "566": "尼日利亚", "578": "挪威", "604": "秘鲁",
  "608": "菲律宾", "616": "波兰", "620": "葡萄牙", "634": "卡塔尔",
  "643": "俄罗斯", "682": "沙特阿拉伯", "702": "新加坡", "710": "南非",
  "724": "西班牙", "752": "瑞典", "756": "瑞士", "764": "泰国",
  "784": "阿联酋", "792": "土耳其", "804": "乌克兰", "818": "埃及",
  "826": "英国", "840": "美国", "858": "乌拉圭", "862": "委内瑞拉",
  "887": "也门", "704": "越南"
};

const PALETTE_ITEM = { color: "#d8e2e3", hover: "#c4d4d6" };

type Tooltip = {
  x: number;
  y: number;
  country: string;
  region: string;
  count: number;
};

const normalizeId = (id: unknown) => String(id ?? "").padStart(3, "0");
const countryName = (id: string, fallback: string) => COUNTRY_LABELS[id] || fallback;

export function GeoMap({
  regionCounts,
  onRegionClick
}: {
  regionCounts: Record<string, number>;
  onRegionClick: (region: string) => void;
}) {
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);
  const [hoveredId, setHoveredId] = useState("");
  const total = Object.values(regionCounts).reduce((sum, value) => sum + value, 0);

  const showTooltip = (
    event: React.MouseEvent<SVGPathElement>,
    id: string,
    fallbackName: string
  ) => {
    const region: string = COUNTRY_REGION[id] ?? "其他";
    const svg = event.currentTarget.ownerSVGElement;
    const bounds = svg?.getBoundingClientRect();
    setTooltip({
      x: event.clientX - (bounds?.left || 0),
      y: event.clientY - (bounds?.top || 0),
      country: countryName(id, fallbackName),
      region,
      count: region === "其他" ? 0 : regionCounts[region] || 0
    });
  };

  return (
    <div className="geo-map-wrap">
      <ComposableMap
        projection="geoNaturalEarth1"
        projectionConfig={{ center: [8, 5], scale: 172 }}
        width={920}
        height={430}
        className="geo-map"
      >
        <Sphere id="map-sphere" fill="#f6fbfb" stroke="#d5e2e4" strokeWidth={0.7} />
        <Graticule stroke="#d9e5e6" strokeWidth={0.35} />
        <Geographies geography={world as never}>
          {({ geographies }) =>
            geographies.map((geo) => {
              const id = normalizeId(geo.id);
              const region = COUNTRY_REGION[id] as RegionKey | undefined;
              const palette = region ? REGION_META[region] : PALETTE_ITEM;
              const fallbackName = String(geo.properties?.name || "未知国家");
              return (
                <Geography
                  key={geo.rsmKey}
                  geography={geo}
                  fill={hoveredId === id ? palette.hover : palette.color}
                  stroke="#ffffff"
                  strokeWidth={0.48}
                  className={region ? "country-region" : "country-other"}
                  tabIndex={region ? 0 : -1}
                  role={region ? "button" : undefined}
                  aria-label={region ? `${countryName(id, fallbackName)}，${region}` : fallbackName}
                  onMouseEnter={(event) => { setHoveredId(id); showTooltip(event, id, fallbackName); }}
                  onMouseMove={(event) => showTooltip(event, id, fallbackName)}
                  onMouseLeave={() => { setHoveredId(""); setTooltip(null); }}
                  onFocus={() => { setHoveredId(id); setTooltip({ x: 380, y: 120, country: countryName(id, fallbackName), region: region || "其他", count: region ? regionCounts[region] || 0 : 0 }); }}
                  onBlur={() => { setHoveredId(""); setTooltip(null); }}
                  onClick={() => region && onRegionClick(region)}
                />
              );
            })
          }
        </Geographies>
        {(Object.entries(REGION_META) as [RegionKey, RegionMeta][]).map(([region, meta]) => (
          <Marker key={region} coordinates={meta.marker}>
            <g className="region-pin" onClick={() => onRegionClick(region)}>
              <circle r={11} fill="#ffffff" opacity={0.94} />
              <circle r={6} fill={meta.color} />
              <text x={12} y={-7}>{region} {regionCounts[region] || 0}</text>
            </g>
          </Marker>
        ))}
      </ComposableMap>
      {tooltip && (
        <div className="map-tooltip" style={{ left: tooltip.x + 12, top: tooltip.y + 12 }}>
          <strong>{tooltip.country}</strong>
          <span>{tooltip.region === "其他" ? "未纳入当前业务区域" : `${tooltip.region} · 当前范围内 ${tooltip.count} 条资讯`}</span>
        </div>
      )}
      <div className="map-source">Natural Earth · world-atlas · ISC</div>
      <div className="geo-map-legend">
        {(Object.entries(REGION_META) as [RegionKey, RegionMeta][]).map(([region, meta]) => (
          <button key={region} onClick={() => onRegionClick(region)} title={meta.countries}>
            <i style={{ background: meta.color }} />
            <span><strong>{region}</strong><small>{regionCounts[region] || 0} 条 · {meta.countries}</small></span>
          </button>
        ))}
        <div className="legend-other">
          <i style={{ background: PALETTE_ITEM.color }} />
          <span><strong>其他</strong><small>未纳入当前业务区域 · 总计 {total} 条区域资讯</small></span>
        </div>
      </div>
    </div>
  );
}
