// 真實台北地理資料（經緯度）與網格配置。
// 比例：1 公里 = 120 單位，一個街廓格子 64 單位 ≈ 530 公尺。北方是 -z。

export const KM = 120;
const LON0 = 121.54, LAT0 = 25.05;
export const geo = (lon, lat) => ({ x: (lon - LON0) * 100.9 * KM, z: -(lat - LAT0) * 110.6 * KM });

// 台北盆地平地（市區）範圍，大致沿著山腳與河岸
const URBAN = [
  [121.475, 25.105], [121.497, 25.118], [121.497, 25.140], [121.512, 25.142], [121.528, 25.117],
  [121.540, 25.124], [121.552, 25.100], [121.572, 25.088], [121.600, 25.086], [121.626, 25.066],
  [121.622, 25.046], [121.585, 25.036], [121.572, 25.018], [121.562, 24.998], [121.575, 24.985],
  [121.562, 24.972], [121.540, 24.984], [121.528, 25.004], [121.508, 25.018], [121.497, 25.033],
  [121.503, 25.062], [121.494, 25.080], [121.478, 25.090],
];
// 河的對岸（新北市的三重、板橋、永和）也是市區，但房子比較矮
const OUTER = [
  [121.440, 25.090], [121.470, 25.088], [121.492, 25.072], [121.496, 25.040], [121.505, 25.015],
  [121.525, 24.998], [121.528, 24.985], [121.510, 24.985], [121.470, 25.000], [121.440, 25.020],
];

// 河流：中心線與寬度（公里）
export const RIVERS = [
  { name: '淡水河', width: 0.42, pts: [[121.545, 24.972], [121.535, 24.992], [121.527, 25.008], [121.513, 25.016], [121.500, 25.025], [121.497, 25.038], [121.505, 25.052], [121.507, 25.066], [121.500, 25.082], [121.482, 25.100], [121.468, 25.118], [121.455, 25.140], [121.440, 25.170]] },
  { name: '基隆河', width: 0.2, pts: [[121.640, 25.060], [121.618, 25.058], [121.600, 25.064], [121.585, 25.070], [121.568, 25.075], [121.553, 25.078], [121.543, 25.083], [121.530, 25.078], [121.520, 25.081], [121.512, 25.092], [121.497, 25.100], [121.482, 25.108], [121.470, 25.116]] },
  { name: '景美溪', width: 0.08, pts: [[121.600, 24.985], [121.575, 24.990], [121.556, 24.992], [121.540, 24.994]] },
];

// 山：位置、海拔（公尺）、山腳半徑（公里）
export const MOUNTAINS = [
  ['七星山', 121.554, 25.167, 1120, 2.6], ['大屯山', 121.522, 25.176, 1092, 2.6], ['紗帽山', 121.543, 25.142, 643, 1.2],
  ['面天山', 121.504, 25.168, 977, 1.8], ['擎天崗', 121.575, 25.165, 760, 2.2], ['五指山', 121.600, 25.130, 699, 2.0],
  ['碧山', 121.588, 25.105, 400, 1.3], ['金面山', 121.573, 25.098, 258, 0.8], ['大崙頭山', 121.585, 25.120, 476, 1.4],
  ['象山', 121.576, 25.027, 183, 0.45], ['四獸山', 121.582, 25.023, 300, 0.8], ['南港山', 121.595, 25.020, 375, 1.2],
  ['拇指山', 121.590, 25.035, 250, 0.7], ['猴山岳', 121.585, 24.985, 551, 1.4], ['二格山', 121.610, 24.970, 678, 1.8],
  ['仙跡岩', 121.548, 24.985, 140, 0.5], ['觀音山', 121.425, 25.135, 616, 2.2], ['天母山', 121.545, 25.125, 300, 0.9],
  ['軍艦岩', 121.520, 25.125, 180, 0.5], ['南港 舊莊', 121.630, 25.035, 400, 1.6], ['內湖 白石湖', 121.600, 25.105, 360, 1.3],
];

// 12 個行政區（標籤位置）
export const DISTRICTS = {
  信義: [121.567, 25.033], 大安: [121.543, 25.027], 中正: [121.517, 25.034], 中山: [121.533, 25.064],
  松山: [121.557, 25.056], 萬華: [121.499, 25.031], 大同: [121.513, 25.064], 內湖: [121.590, 25.075],
  南港: [121.607, 25.050], 士林: [121.525, 25.098], 北投: [121.505, 25.128], 文山: [121.556, 24.995],
};

// 看板 → 最適合的行政區（找不到就依人氣從市中心往外排）
export const BOARD_HOME = {
  Stock: '信義', Tech_Job: '內湖', Soft_Job: '內湖', Gossiping: '中正', HatePolitics: '中正', Hate: '中正',
  C_Chat: '萬華', LoL: '萬華', 'PC_Shopping': '中正', MobileComm: '中正', Baseball: '信義', NBA: '松山',
  Beauty: '大安', WomenTalk: '大安', movie: '信義', Food: '士林', Lifeismoney: '大同', joke: '萬華',
  cat: '文山', 'home-sale': '文山', BabyMother: '內湖', car: '內湖', Japan_Travel: '松山', 'Boy-Girl': '大安',
  marvel: '北投', KoreaStar: '萬華', MacShop: '中正', Military: '北投', iOS: '中正', creditcard: '信義',
  Steam: '萬華', PlayStation: '萬華', NSwitch: '萬華', Tainan: '南港', Kaohsiung: '南港', TaichungBun: '南港',
  sex: '萬華', marriage: '大安', 'e-shopping': '大同', basketballTW: '松山',
};
const CORE_ORDER = ['中正', '信義', '大安', '中山', '松山', '萬華', '大同', '內湖', '南港', '士林', '文山', '北投'];

// 地標：佔用所在格子，不放看板
export const LANDMARKS = [
  { id: '101', name: '台北 101', ll: [121.5645, 25.0340] },
  { id: 'station', name: '台北車站', ll: [121.5170, 25.0478] },
  { id: 'office', name: '總統府', ll: [121.5119, 25.0402] },
  { id: 'cks', name: '中正紀念堂', ll: [121.5219, 25.0346] },
  { id: 'grand', name: '圓山大飯店', ll: [121.5260, 25.0786] },
  { id: 'temple', name: '龍山寺', ll: [121.4999, 25.0371] },
  { id: 'redhouse', name: '西門紅樓', ll: [121.5068, 25.0420] },
  { id: 'sysmh', name: '國父紀念館', ll: [121.5600, 25.0400] },
  { id: 'arena', name: '台北小巨蛋', ll: [121.5497, 25.0514] },
  { id: 'dome', name: '台北大巨蛋', ll: [121.5585, 25.0435] },
  { id: 'wheel', name: '美麗華摩天輪', ll: [121.5574, 25.0832] },
  { id: 'ntu', name: '台灣大學', ll: [121.5368, 25.0174] },
  { id: 'market', name: '士林夜市', ll: [121.5240, 25.0880] },
];
// 松山機場跑道（東西向，約 2.6 公里）
export const AIRPORT = { name: '松山機場', from: [121.539, 25.0685], to: [121.566, 25.0700], width: 0.35 };

// 捷運高架段（其他路線在地下）
export const MRT = [
  { name: '文湖線', color: '#9e6b39', stations: [
    ['動物園', 121.5795, 24.9983], ['木柵', 121.5734, 24.9982], ['萬芳社區', 121.5681, 24.9986], ['萬芳醫院', 121.5582, 24.9993],
    ['辛亥', 121.5571, 25.0055], ['麟光', 121.5587, 25.0185], ['六張犁', 121.5530, 25.0237], ['科技大樓', 121.5435, 25.0262],
    ['大安', 121.5435, 25.0330], ['忠孝復興', 121.5440, 25.0416], ['南京復興', 121.5440, 25.0521], ['中山國中', 121.5440, 25.0608],
    ['松山機場', 121.5520, 25.0630], ['大直', 121.5468, 25.0795], ['劍南路', 121.5556, 25.0848], ['西湖', 121.5674, 25.0822],
    ['港墘', 121.5752, 25.0800], ['文德', 121.5850, 25.0785], ['內湖', 121.5944, 25.0837], ['大湖公園', 121.6022, 25.0838],
    ['葫洲', 121.6072, 25.0727], ['東湖', 121.6159, 25.0675], ['南港軟體園區', 121.6156, 25.0599], ['南港展覽館', 121.6175, 25.0553],
  ] },
  { name: '淡水信義線', color: '#d23b3b', stations: [
    ['圓山', 121.5200, 25.0713], ['劍潭', 121.5250, 25.0845], ['士林', 121.5260, 25.0935], ['芝山', 121.5226, 25.1029],
    ['明德', 121.5190, 25.1098], ['石牌', 121.5155, 25.1144], ['唭哩岸', 121.5063, 25.1207], ['奇岩', 121.5011, 25.1255],
    ['北投', 121.4985, 25.1320],
  ] },
];

// 主要道路：對齊到最近的網格線
export const ROADS = [
  { name: '忠孝東路', axis: 'x', ll: 25.0415, from: 121.517, to: 121.615 },
  { name: '信義路', axis: 'x', ll: 25.0330, from: 121.518, to: 121.575 },
  { name: '南京東路', axis: 'x', ll: 25.0520, from: 121.520, to: 121.585 },
  { name: '民權東路', axis: 'x', ll: 25.0625, from: 121.520, to: 121.600 },
  { name: '和平東路', axis: 'x', ll: 25.0250, from: 121.515, to: 121.560 },
  { name: '中山北路', axis: 'z', ll: 121.5225, from: 25.045, to: 25.110 },
  { name: '敦化南北路', axis: 'z', ll: 121.5490, from: 25.024, to: 25.063 },
  { name: '基隆路', axis: 'z', ll: 121.5620, from: 25.015, to: 25.058 },
  { name: '承德路', axis: 'z', ll: 121.5170, from: 25.050, to: 25.090 },
  { name: '新生南北路', axis: 'z', ll: 121.5330, from: 25.020, to: 25.070 },
];

function inPoly(lon, lat, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distToPolyline(p, pts) {
  let best = Infinity;
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k], b = pts[k + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.z - a.z - t * dz));
  }
  return best;
}
const toLL = (x, z) => [x / (100.9 * KM) + LON0, -z / (110.6 * KM) + LAT0];

// 產生網格：每格是 urban（台北市區）、outer（新北市區）或空地（河、山、河濱公園）
export function buildGrid(CELL, DISTRICT) {
  const rivers = RIVERS.map((r) => ({ ...r, xy: r.pts.map(([lon, lat]) => geo(lon, lat)) }));
  const airport = { a: geo(...AIRPORT.from), b: geo(...AIRPORT.to) };
  const cells = [];
  const lo = geo(121.43, 25.15), hi = geo(121.64, 24.965);
  for (let i = Math.floor(lo.x / CELL); i <= Math.ceil(hi.x / CELL); i++) {
    for (let j = Math.floor(lo.z / CELL); j <= Math.ceil(hi.z / CELL); j++) {
      const x = i * CELL, z = j * CELL;
      const [lon, lat] = toLL(x, z);
      const urban = inPoly(lon, lat, URBAN);
      const outer = !urban && inPoly(lon, lat, OUTER);
      if (!urban && !outer) continue;
      // 只要街廓會碰到河，就留給河與河濱公園
      if (rivers.some((r) => distToPolyline({ x, z }, r.xy) < (r.width * KM) / 2 + DISTRICT * 0.5)) continue;
      const nearAirport = distToPolyline({ x, z }, [airport.a, airport.b]) < AIRPORT.width * KM / 2 + DISTRICT * 0.55;
      cells.push({ i, j, x, z, lon, lat, kind: nearAirport ? 'airport' : urban ? 'urban' : 'outer' });
    }
  }
  return { cells, rivers, airport };
}

// 把看板放進對應的行政區：先放有指定行政區的，其他依人氣從市中心往外排。
// sizeOf(board, rank) = 這個看板要佔幾格街廓，多格時挑彼此相鄰的格子
export function assignBoards(boards, cells, sizeOf = () => 1) {
  const free = cells.filter((c) => c.kind === 'urban' && !c.landmark);
  const taken = new Set();
  const nearestTo = (p) => {
    let best = null, bd = Infinity;
    for (const c of free) {
      if (taken.has(c)) continue;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  };
  const out = new Map();
  let k = 0;
  boards.forEach((b, rank) => {
    const home = BOARD_HOME[b.name] || CORE_ORDER[k++ % CORE_ORDER.length];
    const first = nearestTo(geo(...DISTRICTS[home]));
    if (!first) return;
    taken.add(first);
    const list = [first];
    const n = sizeOf(b, rank);
    // 往旁邊長：優先找跟現有格子相鄰的空格，湊成 2×1 或 2×2
    while (list.length < n) {
      const cx = list.reduce((s, c) => s + c.x, 0) / list.length, cz = list.reduce((s, c) => s + c.z, 0) / list.length;
      let best = null, bd = Infinity;
      for (const c of free) {
        if (taken.has(c)) continue;
        const adj = list.some((o) => Math.abs(o.i - c.i) + Math.abs(o.j - c.j) === 1);
        if (!adj) continue;
        const d = Math.hypot(c.x - cx, c.z - cz) + (list.length === 2 ? 0 : 0);
        if (d < bd) { bd = d; best = c; }
      }
      if (!best) break;
      taken.add(best);
      list.push(best);
    }
    out.set(b.name, { cell: first, cells: list, district: home });
  });
  return out;
}
