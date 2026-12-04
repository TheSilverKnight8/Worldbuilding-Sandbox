import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, Download, RotateCcw } from 'lucide-react';
import { exportWorld, getState } from '../lib/store';
import { Button } from './ui';

// Crash safety (Caleb): a screen that runs into a problem shows this in its place, instead of the
// whole app going blank. Each of a world's views has its own, so the others keep working (the map
// keeps its view and its undo history while the entries fail, say), and one more stands round all
// of them. The changes made before are not lost: the app saves them by itself, apart from the
// screens. From here the world can be exported, the screen tried again, or left for the Worlds page.

interface Props {
  /** What failed, in words: "the map", "the entries". */
  what: string;
  /** When this changes (another page is opened), the screen is tried again. */
  resetKey?: string;
  children: ReactNode;
}

interface State {
  error: Error | null;
  key?: string;
}

export class ScreenError extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    // Another page: try the screen again.
    if (props.resetKey !== state.key) return { key: props.resetKey, error: null };
    return null;
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(`The app ran into a problem in ${this.props.what}:`, error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <ErrorPanel what={this.props.what} error={this.state.error} onRetry={() => this.setState({ error: null })} />;
  }
}

function ErrorPanel({ what, error, onRetry }: { what: string; error: Error; onRetry: () => void }) {
  const open = getState().open;
  const world = open.kind === 'ready' ? open.world : null;
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<string | null>(null);
  const save = async () => {
    if (!world) return;
    setExporting(true);
    const r = await exportWorld(world.id);
    setExporting(false);
    setExported(r.ok ? `Saved a copy of ${world.name} as a file.` : `It could not be exported: ${r.reason}`);
  };
  const base = import.meta.env.BASE_URL;
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center bg-bg px-6 text-center" role="alert" data-testid="screen-error">
      <div className="max-w-lg animate-rise">
        <AlertTriangle className="mx-auto size-8 text-warn" />
        <h1 className="mt-4 text-3xl">Something went wrong in {what}</h1>
        <p className="mt-3 text-muted">
          {world ? `Your changes to ${world.name} up to now are kept: the app saves them by itself. ` : ''}
          You can try again{world ? ', save a copy of the world as a file,' : ''} or go back to your worlds.
        </p>
        <p className="mt-3 break-words font-mono text-xs text-muted">{error.message}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button variant="primary" onClick={onRetry}>
            <RotateCcw className="size-4" />
            Try again
          </Button>
          {world && (
            <Button variant="secondary" onClick={() => void save()} loading={exporting}>
              <Download className="size-4" />
              Export {world.name}
            </Button>
          )}
          {/* A fresh start of the Worlds page (the app saves before it goes). */}
          <Button variant="secondary" onClick={() => window.location.assign(base)}>
            <ArrowLeft className="size-4" />
            Back to worlds
          </Button>
        </div>
        {exported && <p className="mt-3 text-sm">{exported}</p>}
      </div>
    </div>
  );
}
