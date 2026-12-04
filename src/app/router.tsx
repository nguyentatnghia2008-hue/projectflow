/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export const PROJECT_WORKSPACE_TABS = [
  'overview',
  'tasks',
  'members',
  'settings',
] as const;

export type ProjectWorkspaceTab = (typeof PROJECT_WORKSPACE_TABS)[number];

export type RouteMatch =
  | { name: 'login'; next: string | null }
  | { name: 'hub' }
  | {
      name: 'project';
      projectId: string;
      tab: ProjectWorkspaceTab;
    }
  | {
      name: 'join';
      projectId: string;
      token: string;
    }
  | { name: 'not-found'; pathname: string };

export interface RouterLocation {
  pathname: string;
  search: string;
  route: RouteMatch;
}

export interface RouterContextValue extends RouterLocation {
  navigate: (to: string, options?: { replace?: boolean }) => void;
}

function isProjectWorkspaceTab(value: string): value is ProjectWorkspaceTab {
  return (PROJECT_WORKSPACE_TABS as readonly string[]).includes(value);
}

export function parseRoute(pathname: string, search: string): RouteMatch {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);

  if (cleanPath === '/login') {
    const rawNext = params.get('next');
    const safeNext =
      rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//')
        ? rawNext
        : null;
    return { name: 'login', next: safeNext };
  }

  if (cleanPath === '/') {
    return { name: 'hub' };
  }

  const segments = cleanPath.split('/').filter(Boolean);

  // /join/:projectId/:token
  if (segments[0] === 'join' && segments.length === 3) {
    const projectId = decodeURIComponent(segments[1] ?? '');
    const token = decodeURIComponent(segments[2] ?? '');
    if (projectId.length > 0 && token.length > 0) {
      return { name: 'join', projectId, token };
    }
  }

  // /projects/:projectId or /projects/:projectId/:tab
  if (
    segments[0] === 'projects' &&
    (segments.length === 2 || segments.length === 3)
  ) {
    const projectId = decodeURIComponent(segments[1] ?? '');
    if (projectId.length > 0) {
      if (segments.length === 2) {
        return { name: 'project', projectId, tab: 'overview' };
      }
      const tabCandidate = decodeURIComponent(segments[2] ?? '');
      if (isProjectWorkspaceTab(tabCandidate)) {
        return { name: 'project', projectId, tab: tabCandidate };
      }
    }
  }

  return { name: 'not-found', pathname: cleanPath };
}

function readWindowLocation(): RouterLocation {
  const pathname = window.location.pathname || '/';
  const search = window.location.search || '';
  return {
    pathname,
    search,
    route: parseRoute(pathname, search),
  };
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function RouterProvider({ children }: { children: ReactNode }) {
  const [locationState, setLocationState] =
    useState<RouterLocation>(readWindowLocation);

  useEffect(() => {
    const handlePopState = () => {
      setLocationState(readWindowLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const navigate = useCallback(
    (to: string, options?: { replace?: boolean }) => {
      const targetUrl = to.startsWith('/') ? to : `/${to}`;
      if (options?.replace) {
        window.history.replaceState(null, '', targetUrl);
      } else {
        window.history.pushState(null, '', targetUrl);
      }
      setLocationState(readWindowLocation());
    },
    []
  );

  const contextValue = useMemo<RouterContextValue>(
    () => ({
      ...locationState,
      navigate,
    }),
    [locationState, navigate]
  );

  return (
    <RouterContext.Provider value={contextValue}>
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter(): RouterContextValue {
  const context = useContext(RouterContext);
  if (!context) {
    throw new Error('useRouter must be used within a RouterProvider.');
  }
  return context;
}
