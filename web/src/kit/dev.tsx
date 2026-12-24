// Every piece of the kit on one page, for eyes only: /dev-kit.html under `npx vite dev`.
import { render } from 'preact'
import { useState } from 'preact/hooks'

const html = await fetch('/index.html').then((r) => r.text()), css = document.createElement('style')
css.textContent = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!
document.head.prepend(css)
document.documentElement.style.setProperty('--rail', '0px')
const { Icon } = await import('./Icon'), { ICONS } = await import('./icons'), { Avatar } = await import('./Avatar'), { LapTime, RankChip, DeltaPill } = await import('./marks')
const { TrackArt } = await import('./TrackArt'), { Sheet, SheetRow } = await import('./Sheet'), { Segmented, Chip, Skeleton, Empty } = await import('./controls')
const { toast } = await import('./toast'), { Media } = await import('./Media'), { setTheme, themeChoice, mode } = await import('./theme')
setTheme(themeChoice())

// A lap that is nobody's: a closed curve, slow where it bends.
const N = 400, x: number[] = [], y: number[] = [], speed: number[] = [], t: number[] = [0]
for (let i = 0; i <= N; i++) { const a = (i / N) * 2 * Math.PI, r = 100 + 34 * Math.sin(3 * a) + 18 * Math.cos(5 * a + 1); x.push(r * Math.cos(a) * 1.3); y.push(r * Math.sin(a)) }
for (let i = 0; i <= N; i++) {
  const p = (i + N - 6) % N, q = (i + 6) % N, u = Math.atan2(y[i % N]! - y[p]!, x[i % N]! - x[p]!), v = Math.atan2(y[q]! - y[i % N]!, x[q]! - x[i % N]!)
  speed.push(28 - Math.min(18, Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u))) * 38))
  if (i) t.push(t[i - 1]! + Math.hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!) / speed[i]!)
}
const line = { x, y, speed, t }

function Kit() {
  const [seg, setSeg] = useState('a'), [open, set] = useState<'dialog' | 'panel' | 'wide' | null>(null), [n, like] = useState(0)
  const row = { display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center', margin: '20px 0' } as const
  return (
    <div class="k-page" style={{ maxWidth: '1100px' }}>
      <div style={row}><h1 class="k-title">Kit</h1><button class="k-btn small" onClick={() => setTheme(mode() === 'dark' ? 'light' : 'dark')}>Theme</button></div>
      <div style={row}><LapTime s={35.673} size="xl" /><LapTime s={35.673} size="l" /><LapTime s={95.02} size="m" /></div>
      <div style={row}><RankChip rank="record" /><RankChip rank="pb" /><RankChip rank="off" /><DeltaPill s={-0.214} size="l" /><DeltaPill s={3.409} /><DeltaPill s={0.031} level={0.07} /><DeltaPill s={0.2} size="s" /><DeltaPill s={null} /></div>
      <div style={row}>{['new', 'record', 'seen'].map((r, i) => <Avatar key={r} user={{ name: 'Apex Otter', avatarSeed: i * 60 }} size={60} ring={r as 'new'} />)}<Avatar user={{ name: 'Kerb Heron', avatarSeed: 200 }} size={60} plus /><Avatar user={{ name: 'You', avatarSeed: 260 }} /></div>
      <div style={row}>
        <div style={{ width: '320px' }}><Media label="Open the lap" ratio="4 / 5" art={<TrackArt line={line} run foot={0.2} />} scrim onOpen={() => toast('Opened')} onLike={() => like(n + 1)}>
          <span style={{ position: 'absolute', left: '12px', top: '12px' }}><RankChip rank="pb" /></span><span style={{ position: 'absolute', left: '16px', bottom: '16px' }}><LapTime s={35.673} size="l" /></span></Media></div>
        {[0, 90, 200].map((a) => <div key={a} style={{ width: '129px', height: '172px' }}><TrackArt line={line} turn={a} zoom={a ? 1.7 : 1} /></div>)}
        <div style={{ width: '84px', height: '84px' }}><TrackArt line={line} bare at={0.3} /></div><span>{n} likes</span>
      </div>
      <div style={row}><div style={{ width: '320px' }}><Segmented label="View" value={seg} onChange={setSeg} options={[{ value: 'a', label: 'For you' }, { value: 'b', label: 'Following' }]} /></div>
        <Segmented look="tabs" label="Tabs" value={seg} onChange={setSeg} options={[{ value: 'a', label: 'Laps' }, { value: 'b', label: 'Tracks' }, { value: 'c', label: 'Records' }]} /></div>
      <div style={row}><Chip on onClick={() => {}}>Senior</Chip><Chip icon="trophy" onClick={() => {}}>Record</Chip><Chip>Sample</Chip><button class="k-btn primary"><Icon name="square-split-horizontal" size={20} />Compare</button><button class="k-btn">Follow</button><button class="k-icon-btn" aria-label="Like"><Icon name="heart" /></button></div>
      <div style={row}>{(['dialog', 'panel', 'wide'] as const).map((k) => <button key={k} class="k-btn" onClick={() => set(k)}>{k}</button>)}<button class="k-btn" onClick={() => toast('Saved', { action: { label: 'Undo', run: () => {} } })}>Toast</button><button class="k-btn" onClick={() => toast("That didn't load", { bad: true })}>Bad</button></div>
      <div style={{ ...row, maxWidth: '400px' }}><Skeleton h={120} radius={12} /><Skeleton w={36} h={36} radius="50%" /><Skeleton w={200} h={16} /></div>
      <Empty title="Your grid is empty" line="Follow a driver and their laps show up here." art={line} action={{ label: 'Find drivers', href: '#' }} />
      <div style={row}>{Object.entries(ICONS).map(([k, v]) => <span key={k} title={k} style={{ display: 'flex' }}><Icon name={k as keyof typeof ICONS} />{v.length > 1 ? <Icon name={k as keyof typeof ICONS} fill /> : null}</span>)}</div>
      {open ? <Sheet title="Create" kind={open} onClose={() => set(null)}><SheetRow icon={<Icon name="video-camera" />} title="Add video" line="A GoPro recording" /><SheetRow icon={<Icon name="square-split-horizontal" />} title="Post a comparison" on /></Sheet> : null}
    </div>
  )
}
render(<Kit />, document.getElementById('kit')!)
