import { LocationStrategy, LocationChangeListener } from '@angular/common';
import { Injectable } from '@angular/core';

@Injectable()
export class EmbeddedLocationStrategy extends LocationStrategy {
  private _path = '';
  private _listeners: LocationChangeListener[] = [];
  private _history: { path: string; state: any; url: string }[] = [];
  private _currentIndex = -1;
  private _basePath = '';

  constructor() {
    super();
    if (typeof window !== 'undefined') {
      this._basePath = this._extractBasePath();

      window.addEventListener('popstate', (event: PopStateEvent) => {
        const state = event.state;
        if (state?._isAgentNavigation) {
          this._path = state.path;
          const existingIndex = this._history.findIndex(h => h.path === state.path);
          if (existingIndex !== -1) {
            this._currentIndex = existingIndex;
          }
          this._notifyPopState(state);
        } else {
          this._currentIndex = -1;
          this._history = [];
        }
      });
    }
  }

  private _extractBasePath(): string {
    const path = window.location.pathname;
    const match = path.match(/^\/agent\/[^/]+\/[^/]+/);
    return match ? match[0] : path;
  }

  getBaseHref(): string { return '/'; }
  path(_includeHash?: boolean): string { return this._path; }
  prepareExternalUrl(internal: string): string { return internal; }

  pushState(state: any, title: string, url: string, queryParams: string): void {
    const fullPath = url + (queryParams ? '?' + queryParams : '');
    this._path = fullPath;
    if (this._currentIndex < this._history.length - 1) {
      this._history = this._history.slice(0, this._currentIndex + 1);
    }
    const agentViewParams = this._encodeAgentView(fullPath, state);
    const newUrl = `${this._basePath}${agentViewParams}`;
    const historyState = { path: fullPath, ...state, _isAgentNavigation: true, url: newUrl };
    window.history.pushState(historyState, title, newUrl);
    this._history.push({ path: fullPath, state, url: newUrl });
    this._currentIndex = this._history.length - 1;
  }

  replaceState(state: any, title: string, url: string, queryParams: string): void {
    const fullPath = url + (queryParams ? '?' + queryParams : '');
    this._path = fullPath;
    const agentViewParams = this._encodeAgentView(fullPath, state);
    const newUrl = `${this._basePath}${agentViewParams}`;
    const historyState = { path: fullPath, ...state, _isAgentNavigation: true, url: newUrl };
    if (this._currentIndex >= 0) {
      this._history[this._currentIndex] = { path: fullPath, state, url: newUrl };
      window.history.replaceState(historyState, title, newUrl);
    } else {
      this._history.push({ path: fullPath, state, url: newUrl });
      this._currentIndex = 0;
      window.history.pushState(historyState, title, newUrl);
    }
  }

  private _encodeAgentView(path: string, state: any): string {
    const params = new URLSearchParams();
    params.set('_agentView', path);
    if (state?.id) { params.set('_agentId', state.id); }
    const queryString = params.toString();
    return queryString ? `?${queryString}` : '';
  }

  override forward(): void {
    if (this._currentIndex < this._history.length - 1) {
      this._currentIndex++;
      const entry = this._history[this._currentIndex];
      this._path = entry.path;
      window.history.pushState({ ...entry.state, _isAgentNavigation: true }, '', entry.url);
      this._notifyPopState(entry.state);
    }
  }

  override back(): void {
    if (this._currentIndex > 0) {
      this._currentIndex--;
      const entry = this._history[this._currentIndex];
      this._path = entry.path;
      window.history.pushState({ ...entry.state, _isAgentNavigation: true }, '', entry.url);
      this._notifyPopState(entry.state);
    }
  }

  override historyGo(relativePosition?: number): void {
    if (relativePosition === undefined) return;
    const newIndex = this._currentIndex + relativePosition;
    if (newIndex >= 0 && newIndex < this._history.length) {
      this._currentIndex = newIndex;
      const entry = this._history[newIndex];
      this._path = entry.path;
      window.history.pushState({ ...entry.state, _isAgentNavigation: true }, '', entry.url);
      this._notifyPopState(entry.state);
    }
  }

  getState(): unknown {
    if (this._currentIndex >= 0 && this._currentIndex < this._history.length) {
      return this._history[this._currentIndex].state;
    }
    return undefined;
  }

  onPopState(fn: LocationChangeListener): VoidFunction {
    this._listeners.push(fn);
    return () => { this._listeners = this._listeners.filter((l) => l !== fn); };
  }

  private _notifyPopState(state: any): void {
    this._listeners.forEach((fn) => fn({ type: 'popstate', state }));
  }

  static parseAgentView(): { path?: string; id?: string } | null {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const agentView = params.get('_agentView');
    const agentId = params.get('_agentId');
    return agentView ? { path: agentView, id: agentId || undefined } : null;
  }

  static clearAgentView(): void {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    params.delete('_agentView');
    params.delete('_agentId');
    const newSearch = params.toString();
    const newUrl = `${window.location.pathname}${newSearch ? '?' + newSearch : ''}${window.location.hash}`;
    window.history.replaceState({}, '', newUrl);
  }
}
