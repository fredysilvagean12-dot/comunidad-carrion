import { supabase } from './supabase';

const getScreen = (): string => {
  if (typeof window === 'undefined') return 'unknown';
  const ua = navigator.userAgent;
  if (ua.includes('Android')) return 'android';
  if (ua.includes('iPhone') || ua.includes('iPad')) return 'ios';
  if (ua.includes('Windows')) return 'windows';
  if (ua.includes('Mac')) return 'macos';
  return 'unknown';
};

const getDeviceInfo = (): string => {
  if (typeof navigator === 'undefined') return 'unknown';
  return navigator.userAgent || 'unknown';
};

export const logError = async (
  error: Error | string,
  errorInfo?: {
    error?: unknown;
    componentStack?: string | null;
  },
): Promise<void> => {
  const message = error instanceof Error ? error.message : String(error);
  const extraError = errorInfo?.error instanceof Error ? errorInfo.error : null;
  const stack =
    (error instanceof Error ? error.stack : null) ||
    extraError?.stack ||
    errorInfo?.componentStack ||
    null;
  const screen = getScreen();
  const deviceInfo = getDeviceInfo();

  const { error: supaError } = await supabase.from('app_logs').insert({
    error_message: message,
    stack_trace: stack,
    screen,
    device_info: deviceInfo,
  });

  if (supaError) {
    console.error('Failed to log error to Supabase:', supaError);
  }
};

export const setupGlobalErrorHandlers = (): void => {
  if (typeof window === 'undefined') return;

  const originalOnError = window.onerror;
  window.onerror = (message, source, lineno, colno, error) => {
    if (originalOnError) {
      originalOnError.call(window, message, source, lineno, colno, error);
    }
    const resolvedMessage =
      error?.message || (typeof message === 'string' ? message : 'Unknown error');
    logError(resolvedMessage, {
      error,
      componentStack: error?.stack,
    }).catch(() => {});
    return false;
  };

  window.addEventListener('unhandledrejection', (event) => {
    const reason =
      event.reason instanceof Error
        ? event.reason.message
        : String(event.reason ?? 'Unhandled promise rejection');
    logError(reason, {
      error: event.reason,
    }).catch(() => {});
  });
};
