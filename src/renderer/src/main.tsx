import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import { installDevApiShim } from './devApiShim'
import { installRendererLogging } from './log'

installDevApiShim()
installRendererLogging()

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[Prairie PDF] renderer crash', error, info)
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <div className="crash">
          <div className="crash-card">
            <h1>Something went wrong</h1>
            <p>Prairie PDF hit an unexpected error. Your files on disk are untouched.</p>
            <pre>{String(this.state.error?.message || this.state.error)}</pre>
            <button className="primary" onClick={() => window.location.reload()}>
              Reload Prairie PDF
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
