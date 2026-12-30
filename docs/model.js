// 全員に現金を配ったあとの36か月を計算する簡易モデル。金額は兆円、1か月を4分割。
// 物価・円・給料は「配らなかった場合」を1とした倍率(ふだんの物価上昇は含めない)。
(function (root) {
  const BASE = { people: 1.18517, gdp: 663.8, m2: 1295.3, assets: 2522, fx: 162.7, rate: 0.015 }; // people は億人
  const MONTHS = 36, SUB = 4;
  // w: 消費者物価指数のウエイト(総務省 2025年基準から組み替え)。imp/lab: 費用に占める輸入品と人件費(仮定)
  // speed: 1か月に値段が追いつく割合(仮定)。dem: 買いたい圧力の受けやすさ(仮定)
  const SECTORS = [
    { id: 'food', name: '食料・外食', w: 2754, imp: 0.25, lab: 0.35, speed: 0.22, dem: 1.0 },
    { id: 'energy', name: '電気・ガス・燃料', w: 749, imp: 0.60, lab: 0.10, speed: 0.35, dem: 0.5 },
    { id: 'goods', name: '家電・服・車など', w: 2040, imp: 0.40, lab: 0.25, speed: 0.20, dem: 1.1 },
    { id: 'service', name: '旅行・通信・習い事など', w: 1544, imp: 0.10, lab: 0.55, speed: 0.12, dem: 1.0 },
    { id: 'rent', name: '家賃', w: 1861, imp: 0.05, lab: 0.15, speed: 0.025, dem: 0.8 },
    { id: 'public', name: '医療・交通など公共料金', w: 1052, imp: 0.10, lab: 0.60, speed: 0.035, dem: 0.2 }
  ];
  const DEFAULT = { man: 10000, fund: 'print', spend: 0.10, quit: 0.10, boj: 'hike',
    speed: 1, fxLead: 0.35, wage: 0.08, demand: 0.6 };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  function simulate(opt) {
    const c = { ...DEFAULT, ...opt }, total = c.man * BASE.people, k = BASE.m2 / BASE.gdp, h = 1 / SUB;
    const lp = SECTORS.map(() => 0);
    let M = BASE.m2 + total, debt = c.fund === 'bond' ? total : 0, taxed = 0;
    let lw = 0, le = 0, rate = BASE.rate, pe = 0, prev = 0; // 対数の給料・円相場、金利、予想物価上昇率(年)
    const rows = [], hist = [];
    for (let i = 0; i <= MONTHS * SUB; i++) {
      const P = SECTORS.reduce((a, s, j) => a + s.w / 10000 * Math.exp(lp[j]), 0), L = Math.log(P);
      hist.push(L);
      const left = Math.min(1, c.man / 10000 / P);
      const quit = c.quit * left;
      const supply = (1 - 0.6 * quit) * (1 - 0.08 * clamp(le - L, 0, 1.2)); // 人手不足と、輸入しにくさ
      const excess = Math.max(0, M - k * P * BASE.gdp * supply);
      const real = rate - pe; // 実質金利が低いほど早く使う
      const spend = c.spend * clamp(Math.exp(-0.6 * (real - BASE.rate)), 0.5, 2.5);
      const push = spend * excess / (P * BASE.gdp * supply);
      const boost = Math.min(0.02, push * 0.5), y = supply * (1 + boost);
      const Q = (1 + push) / (1 + boost);
      if (i % SUB === 0) {
        const a = Math.max(0, i - 12 * SUB), span = i - a;
        rows.push({ price: P, sectors: lp.map(Math.exp), wage: Math.exp(lw), realWage: Math.exp(lw) / P,
          fx: BASE.fx * Math.exp(le), rate, gdp: y, unmet: 1 - 1 / Q, quit,
          real: c.man / P, debt, taxed: taxed / BASE.people, money: M,
          yoy: span ? Math.exp(L - hist[a]) - 1 : 0 });
      }
      // 値上げが続くほど、値札の付け替えも賃上げも早くなる
      const hurry = 1 + 1.5 * clamp(pe, 0, 2);
      SECTORS.forEach((s, j) => {
        const cost = s.imp * Math.exp(le) + s.lab * Math.exp(lw) + (1 - s.imp - s.lab) * P;
        const goal = Math.log(cost) + c.demand * s.dem * Math.log(Q);
        const gap = goal - lp[j];
        lp[j] += (1 - Math.exp(-s.speed * c.speed * hurry * h)) * gap * (gap < 0 ? 0.3 : 1);
      });
      const wageGoal = L + 1.2 * quit + 0.15 * Math.log(Q);
      lw += (1 - Math.exp(-c.wage * hurry * h)) * Math.max(0, wageGoal - lw);
      // 為替は、いまの物価と、お金の量から見た行き先の間へ先回りする
      const far = Math.log(Math.max(P, M / (k * BASE.gdp * supply)));
      le += (1 - Math.exp(-0.30 * h)) * (L + c.fxLead * (far - L) - 0.3 * clamp(rate - BASE.rate - pe, -1, 0.3) - le);
      const now = (L - prev) * 12 / h; prev = L;
      pe += (1 - Math.exp(-0.25 * h)) * (now - pe);
      const goalRate = c.boj === 'hold' ? BASE.rate : clamp(BASE.rate + 1.5 * Math.max(0, pe), 0, c.boj === 'hard' ? 1 : 0.2);
      rate += (1 - Math.exp(-0.25 * h)) * (goalRate - rate);
      const dt = h / 12;
      // 利上げすると、増えた預金に付く利息のぶんお金も増える
      const interest = Math.max(0, rate - BASE.rate) * 0.5 * Math.max(0, M - BASE.m2) * dt;
      M += interest; if (c.fund === 'bond') debt += interest;
      if (c.fund === 'tax') { const x = Math.min(total / 30, 0.4 * P * BASE.gdp * y) * dt; M -= x; taxed += x; }
    }
    return { total, rows };
  }

  // 結果を左右する仮定を同時に揺らし、中央の8割が入る範囲を出す
  const VARY = [
    ['spend', 'お金を使う速さ', 0.5, 2], ['speed', '値札が変わる速さ', 0.6, 1.6],
    ['demand', '品不足が値段に響く強さ', 0.6, 1.4], ['fxLead', '円安が先回りする強さ', 0.4, 1.6],
    ['wage', '給料が追いつく速さ', 0.5, 2], ['quit', '仕事を辞める人', 0.3, 2.5]
  ];
  function range(opt, n = 400) {
    let seed = 20261230;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const c = { ...DEFAULT, ...opt }, runs = [];
    for (let i = 0; i < n; i++) {
      const v = { ...c };
      VARY.forEach(([key, , a, b]) => { v[key] = c[key] * Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * rnd()); });
      v.quit = Math.min(v.quit, 0.6);
      runs.push(simulate(v).rows);
    }
    const q = (m, key) => { const a = runs.map(r => r[m][key]).sort((x, y) => x - y); return [a[Math.floor(n * .1)], a[Math.floor(n * .9)]]; };
    return Array.from({ length: MONTHS + 1 }, (_, m) => ({ price: q(m, 'price'), fx: q(m, 'fx'), real: q(m, 'real'), realWage: q(m, 'realWage') }));
  }
  function sensitivity(opt) {
    const c = { ...DEFAULT, ...opt };
    return VARY.map(([key, name, a, b]) => {
      const f = x => simulate({ ...c, [key]: Math.min(c[key] * x, key === 'quit' ? .6 : 9) }).rows[MONTHS].price;
      return { name, a, b, low: f(a), high: f(b) };
    }).sort((x, y) => Math.abs(y.high - y.low) - Math.abs(x.high - x.low));
  }
  root.Model = { BASE, MONTHS, SECTORS, DEFAULT, simulate, range, sensitivity };
})(typeof module === 'object' ? module.exports : window);
