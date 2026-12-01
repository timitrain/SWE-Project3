'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorSummary } from '../components/ErrorSummary';
import { Notice } from '../components/StatusText';
import { useApiForm } from '../useApiForm';
import { CompareTable } from './CompareTable';
import { DemoSearchHelp } from './DemoSearchHelp';
import { PharmacyDetails } from './PharmacyDetails';
import {
  comparePublic,
  describeError,
  detailsPublic,
  searchPublic,
  type CompareResponseData,
  type DetailsResponseData,
  type OriginBody,
  type PharmacyGroupData,
  type ResultLineData,
  type SearchResponseData,
} from './public-api';
import { ResultsList } from './ResultsList';
import { emptyForm, SearchForm, type SearchFormValues } from './SearchForm';

/**
 * The consumer screen (feature 003): one page with in-page views, so the visitor's location can stay in this tab's
 * memory and never has to appear in a URL. Results, the origin and the selection live in React state only: nothing
 * is written to browser storage, cookies or the URL. Moving between views adds a history entry holding only the
 * view name (`history.pushState({ view })`), so Back returns to the previous view from memory; a refresh starts a
 * fresh search. Keyboard focus moves to the new view's heading on every view change (FR-033). Every rule (what is
 * ranked, filtered, labelled or allowed in a comparison) is the server's: this file only asks and shows.
 */
type View = 'search' | 'results' | 'compare' | 'details';

interface Shown {
  data: SearchResponseData;
  pharmacies: PharmacyGroupData[];
  term: string;
  origin: OriginBody | undefined;
}

interface Picked {
  pharmacyId: string;
  catalogId: string;
}

const keyOf = (p: Picked) => `${p.pharmacyId}|${p.catalogId}`;

export function SearchApp() {
  const [view, setView] = useState<View>('search');
  const [values, setValues] = useState<SearchFormValues>(emptyForm);
  const [shown, setShown] = useState<Shown | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selection, setSelection] = useState<Picked[]>([]);
  const [selectionMessage, setSelectionMessage] = useState<string | null>(null);
  const [compareData, setCompareData] = useState<CompareResponseData | null>(null);
  const [detailsData, setDetailsData] = useState<DetailsResponseData | null>(null);
  const form = useApiForm();
  const memory = useRef({ shown: null as Shown | null, compareData: null as CompareResponseData | null, detailsData: null as DetailsResponseData | null, view: 'search' as View });
  const searchHeading = useRef<HTMLHeadingElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const compareHeading = useRef<HTMLHeadingElement>(null);
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  const selectionStatus = useRef<HTMLDivElement>(null);
  const offlineRef = useRef<HTMLDivElement>(null);
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    memory.current = { shown, compareData, detailsData, view };
  }, [shown, compareData, detailsData, view]);

  // History: entries hold only the view name; Back shows the previous view from memory.
  useEffect(() => {
    window.history.replaceState({ ...(window.history.state as object | null), view: 'search' }, '');
    const onPop = (e: PopStateEvent) => {
      const v = ((e.state as { view?: View } | null)?.view ?? 'search') as View;
      const m = memory.current;
      if (v === 'compare' && !m.compareData) setView(m.shown ? 'results' : 'search');
      else if (v === 'details' && !m.detailsData) setView(m.shown ? 'results' : 'search');
      else if (v === 'results' && !m.shown) setView('search');
      else setView(v);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /**
   * Offline (FR-029a): nothing from an earlier search may stay on screen, because stock and prices could be out of
   * date. Everything is dropped from memory, the visitor is told in words, and focus moves to the message.
   */
  const goOffline = useCallback((message: string) => {
    setShown(null);
    setSelection([]);
    setSelectionMessage(null);
    setCompareData(null);
    setDetailsData(null);
    setNotice(null);
    setOfflineMessage(message);
    setView('search');
  }, []);


  useEffect(() => {
    const onOffline = () => goOffline('You are offline. Earlier results were cleared because stock and prices may have changed. Search again when your connection is back.');
    const onOnline = () => setOfflineMessage(null);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [goOffline]);

  /** True when the failure was the network and has been handled as offline. */
  const handledOffline = useCallback(
    (e: unknown) => {
      const d = describeError(e);
      if (!d.offline) return false;
      goOffline(`${d.message} Earlier results were cleared because stock and prices may have changed.`);
      return true;
    },
    [goOffline],
  );

  const go = useCallback((v: View) => {
    setView(v);
    // Next's own history keys are kept so its router leaves these entries alone; the only data we add is the view name.
    window.history.pushState({ ...(window.history.state as object | null), view: v }, '');
  }, []);

  // Focus the heading of the new view on every view change, including Back.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const target = { search: searchHeading, results: resultsHeading, compare: compareHeading, details: detailsHeading }[view];
    target.current?.focus();
  }, [view]);
  // Declared after the view-focus effect so the offline message, not the heading, ends up focused.
  useEffect(() => {
    if (offlineMessage) offlineRef.current?.focus();
  }, [offlineMessage, view]);

  const originBody = useCallback((): OriginBody | undefined => {
    if (values.originKind === 'coords' && values.coords) return { kind: 'coords', lat: values.coords.lat, lng: values.coords.lng };
    const a = values.address;
    if (a.line1.trim() === '' && a.postalCode.trim() === '') return undefined; // nothing chosen: the server asks for a location
    return { kind: 'address', address: { line1: a.line1, city: a.city, state: a.state, postalCode: a.postalCode } };
  }, [values]);

  /** 'new' searches from the form, 'more' asks the next page and 'refilter' repeats the shown search with the filter changed (no retyping). */
  const runSearch = useCallback(
    async (page: number, mode: 'new' | 'more' | 'refilter', accessibleOnly: boolean = values.accessibleOnly) => {
      setNotice(null);
      setOfflineMessage(null);
      const append = mode === 'more';
      await form.run(async () => {
        const reuse = mode !== 'new' && memory.current.shown;
        const origin = reuse ? reuse.origin : originBody();
        const term = reuse ? reuse.term : values.term;
        try {
          const data = await searchPublic({ term, origin, accessibleOnly: accessibleOnly || undefined, page });
          if (mode !== 'more') {
            setSelection([]);
            setSelectionMessage(null);
            setCompareData(null);
            setDetailsData(null);
          }
          setShown((prev) => ({
            data,
            pharmacies: append && prev ? [...prev.pharmacies, ...data.pharmacies] : data.pharmacies,
            term: append && prev ? prev.term : term.trim().replace(/\s+/g, ' '),
            origin,
          }));
          if (memory.current.view !== 'results') go('results');
        } catch (e) {
          if (handledOffline(e)) return;
          const d = describeError(e);
          if (d.rateLimited) {
            setNotice(d.message);
            return;
          }
          throw e;
        }
      });
    },
    [form, go, handledOffline, originBody, values.accessibleOnly, values.term],
  );

  /** Coordinates the server resolved for the search, sent back for distances (never the typed address). */
  const coordsOrigin = useCallback(() => {
    const o = memory.current.shown?.data.origin;
    return o ? ({ kind: 'coords', lat: o.lat, lng: o.lng } as const) : undefined;
  }, []);

  const toggle = useCallback(
    async (pharmacy: PharmacyGroupData, line: ResultLineData, checked: boolean) => {
      setSelectionMessage(null);
      const pick = { pharmacyId: pharmacy.pharmacyId, catalogId: line.catalogId };
      if (!checked) {
        setSelection((s) => s.filter((p) => keyOf(p) !== keyOf(pick)));
        return;
      }
      const before = selection;
      setSelection([...before, pick]); // shown at once; undone below if the server refuses it
      try {
        await comparePublic({ items: [...before, pick], origin: coordsOrigin(), purpose: 'select' });
      } catch (e) {
        // Refused: the earlier selection is restored. The reason comes from the server and is shown in words.
        if (handledOffline(e)) return;
        setSelection(before);
        setSelectionMessage(describeError(e).message);
        window.setTimeout(() => selectionStatus.current?.focus(), 0);
      }
    },
    [coordsOrigin, handledOffline, selection],
  );

  const openCompare = useCallback(
    async (items: Picked[] = selection) => {
      setSelectionMessage(null);
      try {
        const data = await comparePublic({ items, origin: coordsOrigin(), purpose: 'view' });
        setCompareData(data);
        if (memory.current.view !== 'compare') go('compare');
      } catch (e) {
        if (handledOffline(e)) return;
        setSelectionMessage(describeError(e).message);
        window.setTimeout(() => selectionStatus.current?.focus(), 0);
      }
    },
    [coordsOrigin, go, handledOffline, selection],
  );

  const dropFromComparison = useCallback(
    async (index: number) => {
      const next = selection.filter((_, i) => i !== index);
      setSelection(next);
      if (next.length >= 2) await openCompare(next);
      else {
        setCompareData(null);
        setSelectionMessage('Select at least two results to compare.');
        go('results');
      }
    },
    [go, openCompare, selection],
  );

  const openDetails = useCallback(
    async (pharmacyId: string) => {
      const s = memory.current.shown;
      if (!s) return;
      setSelectionMessage(null);
      try {
        const data = await detailsPublic(pharmacyId, { term: s.term, origin: coordsOrigin() });
        setDetailsData(data);
        go('details');
      } catch (e) {
        if (handledOffline(e)) return;
        setSelectionMessage(describeError(e).message);
        window.setTimeout(() => selectionStatus.current?.focus(), 0);
      }
    },
    [coordsOrigin, go, handledOffline],
  );

  /** What a directions request starts from: the coordinates the server resolved, else exactly what the visitor gave. */
  const resolved = shown?.data.origin;
  const directionsOrigin: OriginBody | undefined = resolved ? { kind: 'coords', lat: resolved.lat, lng: resolved.lng } : shown?.origin;

  const selectedKeys = useMemo(() => new Set(selection.map(keyOf)), [selection]);

  return (
    <div>
      <div ref={offlineRef} tabIndex={-1} role="status" aria-live="polite" data-testid="offline-message">
        {offlineMessage ? (
          <div className="mb-4">
            <Notice tone="warning">{offlineMessage}</Notice>
          </div>
        ) : null}
      </div>
      {notice ? (
        <div className="mb-4" role="status" data-testid="rate-limited">
          <Notice tone="warning">{notice} Your earlier results are still shown.</Notice>
        </div>
      ) : null}
      {view === 'search' ? (
        <section aria-labelledby="search-h">
          <h2 id="search-h" ref={searchHeading} tabIndex={-1} className="mb-2 text-xl font-bold">
            Search for a medicine
          </h2>
          <p className="mb-4">No account is needed. Type the name of a medicine and where you are, and we show nearby verified pharmacies that have it in stock.</p>
          <ErrorSummary items={form.summary} />
          <SearchForm values={values} onChange={setValues} onSubmit={() => void runSearch(1, 'new')} busy={form.busy} fields={form.fields}>
            <DemoSearchHelp
              onAddress={(address) => setValues((v) => ({ ...v, originKind: 'address', address }))}
              onCoords={(lat, lng, label) => setValues((v) => ({ ...v, originKind: 'coords', coords: { lat, lng, label } }))}
            />
          </SearchForm>
          {shown ? (
            <p>
              <button type="button" className="pf-btn pf-btn-secondary" onClick={() => go('results')}>
                Back to your results for “{shown.term}”
              </button>
            </p>
          ) : null}
        </section>
      ) : null}

      {view === 'results' && shown ? (
        <>
          <p className="mb-3">
            <button type="button" className="pf-btn pf-btn-secondary" onClick={() => go('search')}>
              Change your search
            </button>
          </p>
          <ErrorSummary items={form.summary} />
          <div className="mb-4">
            <label className="flex items-center gap-2" htmlFor="accessible-filter">
              <input
                id="accessible-filter"
                type="checkbox"
                checked={values.accessibleOnly}
                onChange={(e) => {
                  const on = e.target.checked;
                  setValues((v) => ({ ...v, accessibleOnly: on }));
                  void runSearch(1, 'refilter', on);
                }}
              />
              Show only wheelchair accessible pharmacies
            </label>
          </div>
          <div ref={selectionStatus} tabIndex={-1} role="status" aria-live="polite" className="mb-3" data-testid="selection-status">
            {selectionMessage ? <Notice tone="warning">{selectionMessage}</Notice> : null}
            {!selectionMessage && selection.length > 0 ? `${selection.length} result${selection.length === 1 ? '' : 's'} selected for comparison.` : null}
          </div>
          {selection.length > 0 ? (
            <p className="mb-3">
              <button type="button" className="pf-btn" onClick={() => void openCompare()}>
                Compare selected ({selection.length})
              </button>
            </p>
          ) : null}
          <ResultsList
            data={shown.data}
            pharmacies={shown.pharmacies}
            term={shown.term}
            busy={form.busy}
            headingRef={resultsHeading}
            onMore={() => void runSearch(shown.data.page + 1, 'more')}
            selected={selectedKeys}
            onToggle={(p, l, checked) => void toggle(p, l, checked)}
            onDetails={(p) => void openDetails(p.pharmacyId)}
            directionsOrigin={directionsOrigin}
          />
        </>
      ) : null}

      {view === 'compare' && compareData ? (
        <>
          <p className="mb-3">
            <button type="button" className="pf-btn pf-btn-secondary" onClick={() => go('results')}>
              Back to results
            </button>
          </p>
          <CompareTable data={compareData} headingRef={compareHeading} directionsOrigin={directionsOrigin} onDrop={(i) => void dropFromComparison(i)} onDetails={(id) => void openDetails(id)} />
        </>
      ) : null}

      {view === 'details' && detailsData && shown ? (
        <>
          <p className="mb-3">
            <button type="button" className="pf-btn pf-btn-secondary" onClick={() => go(compareData ? 'compare' : 'results')}>
              {compareData ? 'Back to the comparison' : 'Back to results'}
            </button>
          </p>
          <PharmacyDetails data={detailsData} term={shown.term} headingRef={detailsHeading} directionsOrigin={directionsOrigin} />
        </>
      ) : null}
    </div>
  );
}
