import { useEffect, useState, type ReactElement } from 'react';
import { API_BASE_URL, ApiError, checkHealth } from '../services/api';

export interface RoutePlaceholderPageProps {
  title: string;
  description: string;
  showHealthCheck?: boolean;
}

type HealthState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok' }
  | { status: 'error'; message: string };

export function RoutePlaceholderPage({
  title,
  description,
  showHealthCheck = false,
}: RoutePlaceholderPageProps): ReactElement {
  const [health, setHealth] = useState<HealthState>(
    showHealthCheck ? { status: 'loading' } : { status: 'idle' },
  );

  useEffect(() => {
    if (!showHealthCheck) {
      return undefined;
    }
    const controller = new AbortController();
    checkHealth(controller.signal)
      .then(() => {
        if (!controller.signal.aborted) {
          setHealth({ status: 'ok' });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        const message =
          error instanceof ApiError ? error.message : 'Unable to reach backend health endpoint';
        setHealth({ status: 'error', message });
      });

    return () => {
      controller.abort();
    };
  }, [showHealthCheck]);

  const handleRecheck = async (): Promise<void> => {
    setHealth({ status: 'loading' });
    try {
      await checkHealth();
      setHealth({ status: 'ok' });
    } catch (error: unknown) {
      const message =
        error instanceof ApiError ? error.message : 'Unable to reach backend health endpoint';
      setHealth({ status: 'error', message });
    }
  };

  return (
    <section className="card card--taped card--tilted">
      <h1 className="card-title">{title}</h1>
      <p className="card-subtitle">{description}</p>
      {showHealthCheck && (
        <div className="status-row">
          <span
            role="status"
            className={`status-pill ${
              health.status === 'ok'
                ? 'status-pill--ok'
                : health.status === 'error'
                  ? 'status-pill--error'
                  : ''
            }`}
          >
            {health.status === 'loading' && `Checking ${API_BASE_URL}/api/health...`}
            {health.status === 'ok' && `API connected (${API_BASE_URL})`}
            {health.status === 'error' && `API unreachable: ${health.message}`}
          </span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={health.status === 'loading'}
            onClick={() => {
              void handleRecheck();
            }}
          >
            Recheck API
          </button>
        </div>
      )}
    </section>
  );
}
