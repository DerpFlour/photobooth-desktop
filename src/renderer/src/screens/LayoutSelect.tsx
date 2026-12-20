import { Button } from '../components/Button'
import { LayoutPreview } from '../components/LayoutPreview'
import { SwipeRow } from '../components/SwipeRow'
import { getEnabledLayouts } from '../config/layouts'
import { getContent } from '../state/content'
import { useNav } from '../state/nav'
import { useSession } from '../state/session'
import { useSettings } from '../state/settings'

export function LayoutSelect(): React.JSX.Element {
  const nav = useNav()
  const { layoutId, chooseLayout, resetSession } = useSession()
  const { settings } = useSettings()
  const layouts = getEnabledLayouts()
  const showPrices = getContent().pricesEnabled

  return (
    <div className="screen">
      <h1 className="page-title">Choose your layout</h1>

      {/* One row: swipe it with a finger, or drag it with the mouse. */}
      <div className="layout-stage">
        <SwipeRow>
          {layouts.map((l) => (
            <button
              key={l.id}
              className={`card ${l.id === layoutId ? 'selected' : ''}`}
              onClick={() => chooseLayout(l.id)}
            >
              <LayoutPreview layout={l} height={Math.min(500, Math.floor(600 / (l.canvas.width / l.canvas.height)))} />
              <h3>{l.name}</h3>
              <p>{l.photoCount} photos</p>
              {showPrices && (
                // Always takes up its space, so every card stays the same height
                <div
                  className="price-pill"
                  style={{
                    visibility: l.price ? 'visible' : 'hidden',
                    ...(l.pillColor ? { background: l.pillColor, borderColor: l.pillColor } : {}),
                    ...(l.priceColor ? { color: l.priceColor } : {})
                  }}
                >
                  {l.price || '-'}
                </div>
              )}
            </button>
          ))}
        </SwipeRow>
      </div>

      <div className="footer">
        <Button
          label="Back"
          variant="secondary"
          onClick={() => {
            resetSession()
            nav.go({ name: 'home' })
          }}
        />
        <Button label="Next" disabled={!layoutId} onClick={() => nav.go({ name: settings.askCopies ? 'copies' : 'template' })} />
      </div>
    </div>
  )
}