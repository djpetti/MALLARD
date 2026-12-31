import { LitElement, PropertyValues } from "lit";

/**
 * Element that is capable of monitoring the visibility status of its own
 * child elements.
 */
export abstract class VisibilityCheckingContainer extends LitElement {
  /**
   * We keep some additional content loaded even if it's technically
   * offscreen, so we can respond quickly if the user scrolls. This sets the
   * percentage of the viewport that we want to use for the buffer size.
   * @private
   */
  private static readonly VISIBLE_MARGIN_PERCENT = 50;

  private readonly visibleChildren = new Set<Element>();
  private observer?: IntersectionObserver;
  private trackingEnabled = false;

  /** @return {HTMLElement} The element whose direct children we track. */
  protected abstract getParentElement(): HTMLElement;

  /** @return {Element|null} The scrolling grid, or the document viewport. */
  protected abstract getVisibilityRoot(): Element | null;

  /**
   * Called whenever a child element becomes visible.
   * @param {Element[]} _children The elements that became visible.
   * @protected
   */
  protected onChildrenVisible(_children: Element[]) {}

  /**
   * Called whenever a child element becomes invisible.
   * @param {Element[]} _children The elements that became invisible.
   * @protected
   */
  protected onChildrenNotVisible(_children: Element[]) {}

  /** Observe the current children, preserving visibility across viewport resizes. */
  private observeChildren = () => {
    this.observer?.disconnect();
    // Percentage root margins are relative to width. Our buffer is based on height.
    const margin =
      (window.innerHeight *
        VisibilityCheckingContainer.VISIBLE_MARGIN_PERCENT) /
      100;
    const parent = this.getParentElement();
    this.observer = new IntersectionObserver(
      (entries, observer) => {
        // A replaced or disconnected observer can still deliver queued entries.
        if (observer !== this.observer) return;

        const visible: Element[] = [];
        const hidden: Element[] = [];
        const latest = new Map(
          entries.map(({ target, isIntersecting }) => [target, isIntersecting])
        );
        for (const [child, intersects] of latest) {
          if (!child.isConnected || child.parentElement !== parent) continue;
          if (intersects && !this.visibleChildren.has(child)) {
            this.visibleChildren.add(child);
            visible.push(child);
          } else if (!intersects && this.visibleChildren.delete(child)) {
            hidden.push(child);
          }
        }
        if (hidden.length) this.onChildrenNotVisible(hidden);
        if (visible.length) this.onChildrenVisible(visible);
      },
      { root: this.getVisibilityRoot(), rootMargin: `${margin}px 0px` }
    );
    for (const child of parent.children) this.observer.observe(child);
  };

  /** Refresh targets after Lit changes the children or reuses nodes for new data. */
  protected resetVisibilityTracking() {
    if (!this.trackingEnabled || !this.isConnected) return;
    this.visibleChildren.clear();
    this.observeChildren();
  }

  /** Start observing after the element is connected and its content is ready. */
  public enableVisibilityTracking() {
    if (this.trackingEnabled) return;
    this.trackingEnabled = true;
    if (this.isConnected) this.startObserving();
  }

  /** Pause tracking until the container is enabled again. */
  public disableVisibilityTracking() {
    this.trackingEnabled = false;
    this.stopObserving();
  }

  /** Listen for height changes because root margins are fixed at creation. */
  private startObserving() {
    this.observeChildren();
    window.addEventListener("resize", this.observeChildren);
  }

  /** Release targets and the window listener without changing the enabled state. */
  private stopObserving() {
    window.removeEventListener("resize", this.observeChildren);
    this.observer?.disconnect();
    this.observer = undefined;
    this.visibleChildren.clear();
  }

  /** @inheritDoc */
  public override connectedCallback() {
    super.connectedCallback();
    if (this.trackingEnabled) this.startObserving();
  }

  /** @inheritDoc */
  public override disconnectedCallback() {
    this.stopObserving();
    super.disconnectedCallback();
  }

  /**
   * @return {boolean} Whether tracking is enabled.
   */
  public get isTrackingEnabled(): boolean {
    return this.trackingEnabled;
  }

  /**
   * @inheritDoc
   */
  protected override firstUpdated(_: PropertyValues) {
    this.enableVisibilityTracking();
  }
}
