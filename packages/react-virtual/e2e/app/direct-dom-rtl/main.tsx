import React from 'react'
import ReactDOM from 'react-dom/client'
import { useVirtualizer } from '@tanstack/react-virtual'

const params = new URLSearchParams(window.location.search)
const mode = params.get('mode') as 'position' | 'transform'

const App = () => {
  const parentRef = React.useRef<HTMLDivElement>(null)

  const virtualizer = useVirtualizer({
    count: 200,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 100,
    horizontal: true,
    isRtl: true,
    directDomUpdates: true,
    directDomUpdatesMode: mode,
  })

  return (
    <div
      ref={parentRef}
      id="scroll-container"
      dir="rtl"
      style={{ width: 500, height: 120, overflow: 'auto' }}
    >
      <div
        ref={virtualizer.containerRef}
        style={{ position: 'relative', height: 100 }}
      >
        {virtualizer.getVirtualItems().map((v) => (
          <div
            key={v.key}
            ref={virtualizer.measureElement}
            data-index={v.index}
            style={{
              position: 'absolute',
              top: 0,
              height: '100%',
              // `'position'` mode replaces a leftover `left: 0`.
              ...(mode === 'transform' ? { right: 0 } : { left: 0 }),
            }}
          >
            <div style={{ width: 100 }}>Column {v.index}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
