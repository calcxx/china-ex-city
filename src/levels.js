// 等级定义（与 jp-footprint 保持一致的五级 + 未去过）。颜色只在这里定义，main.js 启动时写成 CSS 变量 --l1…--l5
export const LEVELS = [
  { value: 5, name: '居住', color: '#FF7E7E', hint: '曾长期居住生活' },
  { value: 4, name: '住宿', color: '#FFB57E', hint: '曾留宿至少一晚' },
  { value: 3, name: '游玩', color: '#FFE57E', hint: '观光、游览或用餐' },
  { value: 2, name: '休息', color: '#A8FFBE', hint: '换乘或短暂停留' },
  { value: 1, name: '路过', color: '#88AEFF', hint: '乘车或经停经过' },
  { value: 0, name: '没去过', color: '#FFFFFF', hint: '' },
];

export const levelOf = value => LEVELS.find(l => l.value === value) ?? LEVELS.at(-1);

// 一组等级按钮（等级弹窗、画笔共用），attrs(level) 返回额外的属性字符串
export const levelButtons = (attrs = () => '') => LEVELS.map(l =>
  `<button data-level="${l.value}" style="--c:${l.color}"${attrs(l)}>${l.name}</button>`).join('');

// 统计：各等级数量、总分、已去城市数
export const tally = (levels, units) => {
  const counts = Object.fromEntries(LEVELS.map(l => [l.value, 0]));
  let score = 0;
  for (const u of units) {
    const lv = levels[u.code] ?? 0;
    counts[lv]++;
    score += lv;
  }
  return { counts, score, visited: units.length - counts[0], total: units.length };
};
