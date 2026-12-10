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
].map(([id, name, title, genre, bpm, theme, root]) => ({
  id: String(id),
  name: String(name),
  title: String(title),
  genre: String(genre),
  bpm: Number(bpm),
  theme: Number(theme),
  root: Number(root),
  beats: 256,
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
