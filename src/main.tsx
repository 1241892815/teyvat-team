import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

/** 兜底：任何渲染异常都显示出来，而不是整屏变黑 */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 24, color: '#ff9a9a', fontFamily: 'system-ui', fontSize: 13, lineHeight: 1.8 }}>
          <b>页面出错了</b>
          <p style={{ color: '#cfd4e2' }}>
            {this.state.error.message}
          </p>
          <p style={{ color: '#8f95a8' }}>把这段文字截图发给我就能定位。</p>
        </div>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
