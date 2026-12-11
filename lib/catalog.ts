export const guestCredits: Record<string, { artist: string; license: string; source: string; preview: number }> = {
  elevate: { artist: 'Fupi', license: 'CC0 1.0', source: 'elevate-instrument-tracks', preview: 33.1 },
  glitch: { artist: 'Gichco', license: 'CC0 1.0', source: 'bright-glitch-dnb-theme-piano', preview: 72 },
  led: { artist: 'ClaytonMM', license: 'CC BY 4.0', source: 'led', preview: 32 },
}
export const tracks = [
  ['violet', 'VIOLET SIGNAL', '紫罗兰讯号', 'Artcore', 168, 0, 0],
  ['afterglow', 'AFTERGLOW', '海平线残光', 'Future Bass', 144, 1, 3],
  ['redshift', 'RED SHIFT', '赤移协议', 'J-Core', 182, 2, 2],
  ['nocturne', 'NOCTURNE', '潮汐夜曲', 'Piano', 102, 3, 5],
  ['aphelion', 'APHELION', '远日点', 'Trance', 150, 0, 7],
  ['undertow', 'UNDERTOW', '逆潮', 'Drum & Bass', 174, 1, 8],
  ['ignition', 'IGNITION', '脉冲点火', 'Hardcore', 190, 2, 9],
  ['glass', 'GLASS ORBIT', '玻璃轨道', 'Electronic', 128, 3, 11],
  ['polaris', 'POLARIS', '北极星来信', 'Artcore', 160, 0, 4],
  ['return', 'RETURN VECTOR', '归航矢量', 'Future Bass', 152, 1, 6],
  ['elevate', 'ELEVATE', '升空', 'Melodic Electronic', 174, 1, 0, 468],
  ['glitch', 'i++', '明亮碎拍钢琴', 'Glitch Drum & Bass', 160, 0, 0, 608.13],
  ['led', 'LED', '琴键与脉冲', 'Piano Groove', 120, 2, 0, 184.128],
].map(([id, name, title, genre, bpm, theme, root, length]) => ({
  id: String(id),
  name: String(name),
  title: String(title),
  genre: String(genre),
  bpm: Number(bpm),
  theme: Number(theme),
  root: Number(root),
  beats: Number(length ?? 256),
}))
export type Track = (typeof tracks)[number] & { visible?: boolean }
export const difficulties = ['NORMAL', 'HARD', 'EXPERT'] as const
export const palettes = ['#bf9dff', '#79eff2', '#ffb05e', '#ff86bc']
export const characters = [
  {
    name: '澪',
    alias: 'MIO',
    job: '讯号导航员',
    bio: '星潮站失联那晚，澪从噪声中找到了第一段旋律。她用老式录音机保存每一条完整的回声，等着有一天把它们送回故乡。',
  },
  {
    name: '汐',
    alias: 'USHIO',
    job: '深潮测绘师',
    bio: '汐来自沉入海底的第七城区。她将潮汐数据写成和弦，借此定位那些早已从地图上消失的街道。',
  },
  {
    name: '燧',
    alias: 'SUI',
    job: '环轨机械师',
    bio: '燧把维修列车改装成了移动音响。在最危险的轨段，他借助鼓点辨认推进器的故障，并带着整列车穿过赤色风暴。',
  },
  {
    name: '绯',
    alias: 'HIBI',
    job: '天穹观测员',
    bio: '绯守着仍在运转的旧观测站。每到午夜，她会为未能归航的人演奏一首曲子，并把旋律送向环轨。',
  },
]

export const logs = [
  {
    chapter: '01 · 无声之夜',
    unlock: 0,
    entry:
      '从地面撤离后，人们把四座城区接入环绕行星的轨道。每座站点用一组和弦对时。星潮站失联那一刻，其余三座站的和弦全都晚了一拍。澪从值班录音中听出，那一拍是一列仍在行驶的归航列车。',
  },
  {
    chapter: '02 · 潮汐地图',
    unlock: 1,
    entry:
      '汐让测绘探针沉入早已关闭的水下城区。探针回传的不是坐标，而是一段无人奏过的复调。她把四条旋律标在旧地图上，发现它们指向轨道与海面相接的同一处闸口。',
  },
  {
    chapter: '03 · 赤色风暴',
    unlock: 3,
    entry:
      '风暴摧毁了环轨机械时钟。燧将列车引擎接进扩声器，用节拍控制每一次制动。其他操作员按他的鼓点打开闸门，失联列车第一次穿过了从地图上消失的轨段。',
  },
  {
    chapter: '04 · 归航坐标',
    unlock: 5,
    entry:
      '绯用观测站最后的电力，把三个城区的回声送进星潮站。那列归航车用车窗灯回了四次短闪。此前失联的人们一直在黑暗中维护轨道，只等有一天重新听见其余人的演奏。',
  },
] as const
