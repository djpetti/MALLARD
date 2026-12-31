/**
 * Find the latest observer of a target in the jsdom mock.
 * @param {Element} target The element under test.
 * @return {object} The observer, its options and a callback simulator.
 */
export function observerFor(target: Element) {
  const mock = IntersectionObserver as jest.MockedClass<
    typeof IntersectionObserver
  >;
  for (let i = mock.mock.results.length - 1; i >= 0; i--) {
    const observer = mock.mock.results[i]
      .value as jest.Mocked<IntersectionObserver>;
    if (observer.observe.mock.calls.some(([element]) => element === target)) {
      const [callback, options] = mock.mock.calls[i];
      return {
        observer,
        options,
        notify(...entries: [Element, boolean][]) {
          callback(
            entries.map(
              ([target, isIntersecting]) =>
                ({ target, isIntersecting } as IntersectionObserverEntry)
            ),
            observer
          );
        },
      };
    }
  }
  throw new Error("No intersection observer for " + target.tagName);
}
