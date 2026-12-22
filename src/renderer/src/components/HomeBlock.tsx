// The middle of the home screen: booth name, line, instructions and the buttons.
// The real home screen and the live preview in Admin both use it, so they always match.

export const autoLogoSize = (name: string): number => Math.max(90, Math.min(230, Math.floor(1400 / (name.length * 0.62))))

const family = (font: string): string | undefined => (font ? `"${font}", "Segoe UI", system-ui, sans-serif` : undefined)

export type HomeHandlers = {
  onHoldStart: () => void
  onHoldEnd: () => void
  onStart: () => void
  onRecent: () => void
}

export function HomeBlock(props: { settings: AppSettings; handlers?: HomeHandlers }): React.JSX.Element {
  const s = props.settings
  const h = props.handlers
  const name = s.brandName || 'Click'
  const nameSize = s.homeNameSize > 0 ? s.homeNameSize : autoLogoSize(name)
  const gap = Math.max(0, s.homeNameGap)

  return (
    <div className="home2" style={{ transform: s.homeOffsetY ? `translateY(${s.homeOffsetY}px)` : undefined }}>
      <h1
        className="brand"
        style={{ fontSize: nameSize, fontFamily: family(s.homeNameFont), color: s.homeNameColor || undefined }}
        onPointerDown={h?.onHoldStart}
        onPointerUp={h?.onHoldEnd}
        onPointerLeave={h?.onHoldEnd}
        onPointerCancel={h?.onHoldEnd}
      >
        {name}
      </h1>
      {s.homeRule ? <div className="brand-rule" style={{ margin: `${Math.max(0, (gap - 4) / 2)}px 0` }} /> : <div style={{ height: gap }} />}
      <p
        className="brand-instructions"
        style={{ fontSize: s.homeInstrSize, fontFamily: family(s.homeInstrFont), color: s.homeInstrColor || undefined, margin: `0 0 ${s.homeInstrGap}px` }}
      >
        {s.brandInstructions}
      </p>
      <button
        className="hero-btn"
        style={{ fontSize: s.homeBtnSize, fontFamily: family(s.homeBtnFont), color: s.homeBtnColor || undefined }}
        onClick={h?.onStart}
      >
        {s.brandButton || 'Take pictures'}
      </button>
      {s.showRecentOnHome && (
        <button
          className="ghost-btn"
          style={{ marginTop: s.homeBtnGap, fontSize: s.homeGhostSize, fontFamily: family(s.homeGhostFont), color: s.homeGhostColor || undefined }}
          onClick={h?.onRecent}
        >
          View recent sessions
        </button>
      )}
    </div>
  )
}

// A small copy of the home screen (the real 1920x1080 layout, scaled down).
export function HomePreview(props: { settings: AppSettings; width: number }): React.JSX.Element {
  const scale = props.width / 1920
  return (
    <div
      style={{
        position: 'relative', width: props.width, height: 1080 * scale, overflow: 'hidden', borderRadius: 18,
        background: 'var(--page-bg, var(--bg))', boxShadow: '0 8px 30px rgba(15, 42, 92, 0.18)', pointerEvents: 'none'
      }}
    >
      <div className="screen home" style={{ inset: 'auto', left: 0, top: 0, width: 1920, height: 1080, transform: `scale(${scale})`, transformOrigin: 'top left', animation: 'none' }}>
        <HomeBlock settings={props.settings} />
      </div>
    </div>
  )
}