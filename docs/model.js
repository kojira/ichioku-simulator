// 全員に現金を配ったときの簡易モデル。金額の単位は兆円、時間は年。
(function (root) {
  const BASE = { people: 1.18517, gdp: 663.8, m2: 1295.3, assets: 2522, fx: 162.7 }; // people は億人
  const YEARS = 20, STEPS = 60; // 1年を60分割
  // man: 1人あたり万円, fund: print|bond|tax, spend: 余ったお金を1年に使う割合, quit: 仕事を辞める割合
  function simulate({ man, fund, spend, quit }) {
    const total = man * BASE.people; // 万円×億人 = 兆円
    const k = BASE.m2 / BASE.gdp, dt = 1 / STEPS;
    let M = BASE.m2 + total, debt = fund === 'bond' ? total : 0, P = 1, pi = 0, taxed = 0;
    const rows = [];
    for (let i = 0; i <= YEARS * STEPS; i++) {
      const left = Math.min(1, man / 10000 / P);           // 給付金の実質的な値打ち(1億円=1)
      const base = 1 - 0.6 * quit * left;                   // 働く人が減った分の生産
      const excess = M - k * P * BASE.gdp * base;           // ふだん必要な量を超えたお金
      const s = spend * (1 + Math.min(Math.max(pi, 0), 3)); // 物価が上がるほど早く使う
      const push = s * excess / (P * BASE.gdp * base);      // 生産力に対する買いたい圧力
      const boost = Math.max(0, Math.min(0.02, push * 0.5)); // 余力で増やせる生産は2%まで
      const y = base * (1 + boost);
      if (i % (STEPS / 12) === 0) rows.push({
        t: i / STEPS, price: P, gdp: y, fx: BASE.fx * P * (1 + 0.25 * Math.min(Math.max(pi, 0), 2)),
        real: man / P, taxed: taxed / BASE.people, debt, money: M });
      const d = push > 0 ? Math.max(0, push - boost) : push * 0.3; // 物価は下がりにくい
      pi += (d - pi) * dt * 4;
      P *= Math.exp(d * dt);
      if (fund === 'bond') { const r = debt * 0.03 * dt; debt += r; M += r; } // 利払いも借金
      if (fund === 'tax') { const x = Math.min(total / 30, 0.4 * P * BASE.gdp * y) * dt; M -= x; taxed += x; }
    }
    return { total, rows };
  }
  root.Model = { BASE, YEARS, simulate };
})(typeof module === 'object' ? module.exports : window);
