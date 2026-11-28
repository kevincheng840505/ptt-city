// 示範資料產生器：沒有網路或抓不到 PTT 時使用，前後端共用。

export const DEMO_BOARDS = [
  { name: 'Gossiping', nuser: 18000, cls: '綜合', title: '◎[八卦] 晚上吃什麼' },
  { name: 'C_Chat', nuser: 9000, cls: '閒談', title: '◎[希洽] 板主徵選中' },
  { name: 'Stock', nuser: 7500, cls: '學術', title: '◎[股版] 散戶的天堂' },
  { name: 'Baseball', nuser: 5200, cls: '棒球', title: '◎[棒球] 季後賽開打' },
  { name: 'NBA', nuser: 4300, cls: '籃球', title: '◎[NBA] 新球季' },
  { name: 'Lifeismoney', nuser: 3800, cls: '省錢', title: '◎[省錢] 好康分享' },
  { name: 'HatePolitics', nuser: 3500, cls: '政治', title: '◎[黑特] 理性討論' },
  { name: 'Beauty', nuser: 2900, cls: '聊天', title: '◎[表特] 版' },
  { name: 'LoL', nuser: 2500, cls: '遊戲', title: '◎[LoL] 世界賽' },
  { name: 'Tech_Job', nuser: 1900, cls: '工作', title: '◎[科技] 工程師聚集地' },
  { name: 'movie', nuser: 1600, cls: '娛樂', title: '◎[電影] 影評討論' },
  { name: 'Food', nuser: 1100, cls: '美食', title: '◎[美食] 吃貨天地' },
  { name: 'MobileComm', nuser: 1000, cls: '通訊', title: '◎[行動] 手機討論' },
  { name: 'joke', nuser: 700, cls: '笑話', title: '◎[笑話] 讓你笑一笑' },
  { name: 'cat', nuser: 500, cls: '寵物', title: '◎[貓咪] 喵' },
  { name: 'WomenTalk', nuser: 2100, cls: '聊天', title: '◎[女孩] 聊心事' },
  { name: 'Soft_Job', nuser: 900, cls: '工作', title: '◎[軟體] 工程師' },
  { name: 'PC_Shopping', nuser: 850, cls: '電腦', title: '◎[裝機] 電蝦' },
  { name: 'home-sale', nuser: 1300, cls: '房屋', title: '◎[房屋] 買賣' },
  { name: 'BabyMother', nuser: 800, cls: '親子', title: '◎[媽寶] 育兒' },
  { name: 'car', nuser: 1200, cls: '汽車', title: '◎[汽車] 討論' },
  { name: 'Japan_Travel', nuser: 1400, cls: '旅遊', title: '◎[日旅] 出發' },
  { name: 'Boy-Girl', nuser: 1500, cls: '感情', title: '◎[男女] 版' },
  { name: 'KoreaStar', nuser: 1100, cls: '韓星', title: '◎[韓星] 追星' },
  { name: 'iOS', nuser: 700, cls: '手機', title: '◎[iOS] 討論' },
  { name: 'creditcard', nuser: 950, cls: '理財', title: '◎[卡版] 回饋' },
  { name: 'Steam', nuser: 1000, cls: '遊戲', title: '◎[Steam] 特價' },
  { name: 'PlayStation', nuser: 600, cls: '遊戲', title: '◎[PS] 討論' },
  { name: 'NSwitch', nuser: 900, cls: '遊戲', title: '◎[NS] 討論' },
  { name: 'Military', nuser: 650, cls: '軍事', title: '◎[軍事] 討論' },
  { name: 'marriage', nuser: 750, cls: '婚姻', title: '◎[婚姻] 版' },
  { name: 'e-shopping', nuser: 550, cls: '購物', title: '◎[網購] 版' },
  { name: 'basketballTW', nuser: 600, cls: '籃球', title: '◎[台籃] 版' },
  { name: 'marvel', nuser: 1000, cls: '靈異', title: '◎[飄版] 怪力亂神' },
  { name: 'Kaohsiung', nuser: 500, cls: '地區', title: '◎[高雄] 版' },
  { name: 'TaichungBun', nuser: 520, cls: '地區', title: '◎[台中] 版' },
];

const SYL = ['ka', 'mi', 'ro', 'zen', 'tai', 'pei', 'lin', 'chen', 'wu', 'huang', 'kevin', 'neo', 'fox', 'cat', 'moon', 'star', 'bear', 'yo', 'ji', 'po'];
const PUSHES = ['推', '推', '推', '→', '→', '噓'];
const TEXTS = ['笑死', '真的假的', '樓下怎麼說', '五樓好正', '先推再看', '這個不行', '有卦嗎', '已經不意外了', '可憐哪', '專業推', '好扯', '有圖有真相', '跟我想的一樣', '感謝分享', '你各位啊', '笑了', '可以噓嗎', '頭香'];
const TAGS = ['[問卦]', '[閒聊]', '[情報]', '[新聞]', '[討論]', '[心得]', '[請益]', '[分享]', '[爆卦]', '[創作]'];
const TOPICS = ['今天很冷', '大家晚餐吃什麼', '本週新番整理', '某某宣布重大消息', '這樣算不算合理', '第一次去的感想', '新手入門該注意什麼', '自己做的小東西', '颱風假', '捷運上看到的事',
  '加薪 3%', '台北房價', '珍奶要幾分糖', '主管半夜傳訊息', '貓咪又打翻杯子', '週末去哪玩', '手機掉進馬桶', '跨年煙火', '巷口新開的店', '高鐵票秒殺'];

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const title = () => `${pick(TAGS)} ${pick(TOPICS)}${Math.random() < 0.4 ? pick(['？', '!!', '…', '的八卦']) : ''}`;

// 示範資料：每篇文章是城市裡的一塊地，推文越多樓蓋越高。
// 為了讓不登入也看得到「小屋慢慢蓋成摩天大樓」，隨時都有一篇「爆文」吸走將近一半的推文，推到 120 推（約一分半）就換一篇。
export function createDemo() {
  const users = [];
  for (let i = 0; i < 160; i++) users.push(pick(SYL) + pick(SYL) + (Math.random() < 0.5 ? Math.floor(Math.random() * 1000) : ''));
  // 每個帳號有偏好的看板，所以會在少數幾區之間跑來跑去
  const home = new Map(users.map((u) => [u, [pick(DEMO_BOARDS), pick(DEMO_BOARDS), pick(DEMO_BOARDS)]]));
  const maxUser = Math.max(...DEMO_BOARDS.map((b) => b.nuser));
  const posts = new Map(DEMO_BOARDS.map((b) => [b.name, []]));
  let seq = 0, pseq = 0;
  const newPost = (board, pushes = 0) => {
    const p = { post: `demo:${board.name}:${++pseq}`, board: board.name, author: pick(users), title: title(), pushes };
    const list = posts.get(board.name);
    list.push(p);
    if (list.length > 70) list.shift();
    return p;
  };
  const postEvent = (p, seed = false) => ({ id: ++seq, type: 'post', board: p.board, user: p.author, author: p.author, text: p.title, title: p.title, post: p.post, pushes: p.pushes, seed, time: Date.now() });

  // 開站時已經存在的文章：多數只有幾推，少數是高樓
  const seeds = [];
  for (const b of DEMO_BOARDS) {
    const pop = Math.sqrt(b.nuser / maxUser);
    const n = Math.round(5 + 13 * pop);
    for (let k = 0; k < n; k++) {
      const r = Math.random();
      const pushes = Math.floor(r ** 6 * 110 * (0.25 + pop * 0.75) + (r > 0.4 ? Math.random() * 8 : 0));
      seeds.push(postEvent(newPost(b, pushes), true));
    }
  }

  let viral = null, viralUntil = 0;
  function next() {
    const now = Date.now();
    if (!viral || now > viralUntil || viral.pushes >= 120) {
      // 換一篇新的爆文：先在熱門看板發文（一間小屋），接下來推文湧入
      const b = weighted();
      viral = newPost(b);
      viralUntil = now + 150000;
      return postEvent(viral);
    }
    const user = pick(users);
    if (Math.random() < 0.5) return pushEvent(viral, user);
    const favs = home.get(user);
    const board = Math.random() < 0.7 ? pick(favs) : weighted();
    if (Math.random() < 0.07) return postEvent(newPost(board));
    // 推文偏向本來就熱門的文章（越多人推越多人推）
    const list = posts.get(board.name);
    const total = list.reduce((s, p) => s + p.pushes + 3, 0);
    let x = Math.random() * total, target = list[list.length - 1];
    for (const p of list) if ((x -= p.pushes + 3) < 0) { target = p; break; }
    return pushEvent(target, user);
  }
  function pushEvent(p, user) {
    p.pushes++;
    return { id: ++seq, type: 'push', board: p.board, user, tag: pick(PUSHES), text: pick(TEXTS), title: p.title, author: p.author, post: p.post, pushes: p.pushes, time: Date.now() };
  }
  next.seeds = seeds;
  return next;
}

function weighted() {
  const total = DEMO_BOARDS.reduce((s, b) => s + b.nuser, 0);
  let r = Math.random() * total;
  for (const b of DEMO_BOARDS) if ((r -= b.nuser) < 0) return b;
  return DEMO_BOARDS[0];
}
